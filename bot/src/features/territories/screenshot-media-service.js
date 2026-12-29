function normalizeScreenshotMediaMessages(messages = []) {
  const seen = new Set();
  return (Array.isArray(messages) ? messages : []).map(item => {
    const chatId=String(item?.chatId ?? item?.chat_id ?? '').trim();
    const messageId=Number(item?.messageId ?? item?.message_id);
    const kind=String(item?.kind || 'moderation');
    if(!chatId||!Number.isSafeInteger(messageId)||messageId<=0) return null;
    if(!['storage','moderation'].includes(kind)) return null;
    const key=`${chatId}:${messageId}`;
    if(seen.has(key)) return null;
    seen.add(key);
    return { chatId, messageId, kind };
  }).filter(Boolean);
}

export function createScreenshotMediaService({ telegram } = {}) {
  async function saveScreenshotWithMediaMessages(env, screenshotStatement, screenshotId, messages = []) {
    const refs=normalizeScreenshotMediaMessages(messages);
    if(!refs.length || refs.length!==(Array.isArray(messages)?messages.length:0)) throw new Error('Telegram screenshot message reference is missing or incomplete');
    const now=Date.now();
    const statements=[
      screenshotStatement,
      ...refs.map(ref=>env.DB.prepare(`
        INSERT OR IGNORE INTO screenshot_media_messages
          (screenshot_id,chat_id,message_id,kind,created_at)
        VALUES(?,?,?,?,?)
      `).bind(String(screenshotId),ref.chatId,ref.messageId,ref.kind,now)),
    ];
    try{
      await env.DB.batch(statements);
    }catch(error){
      // If the atomic screenshot insert failed, still try to persist only the
      // external message coordinates. The caller will attempt compensation;
      // failed Telegram deletions remain visible as orphan media references.
      try{
        await env.DB.batch(statements.slice(1));
      }catch(referenceError){
        console.warn('Screenshot media fallback reference persistence failed:',String(referenceError?.message||referenceError));
      }
      throw error;
    }
    return refs;
  }

  async function attemptTelegramScreenshotMessageDeletes(env, messages = []) {
    const refs=normalizeScreenshotMediaMessages(messages);
    let deleted=0,failed=0;
    const deletedRefs=[];
    for(const ref of refs){
      try{
        const result=await telegram(env,'deleteMessage',{
          chat_id:ref.chatId,
          message_id:ref.messageId,
        });
        const description=String(result?.data?.description||'');
        const alreadyDeleted=result?.data?.error_code===400 && /message to delete not found/i.test(description);
        if((result?.response?.ok && result?.data?.ok)||alreadyDeleted){
          deleted+=1;
          deletedRefs.push(ref);
        } else {
          failed+=1;
          console.warn('Telegram screenshot media deletion failed:',{
            chatId:ref.chatId,messageId:ref.messageId,
            status:result?.response?.status||null,
            errorCode:result?.data?.error_code||null,
            description:description||'Telegram rejected deleteMessage',
          });
        }
      }catch(error){
        failed+=1;
        console.warn('Telegram screenshot media deletion error:',{
          chatId:ref.chatId,messageId:ref.messageId,
          error:String(error?.message||error),
        });
      }
    }
    return {attempted:refs.length,deleted,failed,deletedRefs};
  }

  async function deleteTelegramScreenshotMessages(env, messages = []) {
    const {attempted,deleted,failed}=await attemptTelegramScreenshotMessageDeletes(env,messages);
    return {attempted,deleted,failed};
  }

  async function removeScreenshotModerationButtons(env,screenshotId,extraMessages=[]) {
    const id=String(screenshotId||'').trim();
    const rows=id?await env.DB.prepare(`
      SELECT chat_id,message_id,kind
      FROM screenshot_media_messages
      WHERE screenshot_id=? AND kind='moderation'
      ORDER BY created_at ASC,chat_id ASC,message_id ASC
    `).bind(id).all():{results:[]};
    const refs=normalizeScreenshotMediaMessages([
      ...(rows.results||[]).map(row=>({chatId:row.chat_id,messageId:row.message_id,kind:'moderation'})),
      ...(Array.isArray(extraMessages)?extraMessages:[]).map(row=>({...row,kind:'moderation'})),
    ]);
    let cleared=0,failed=0;
    for(const ref of refs){
      try{
        const result=await telegram(env,'editMessageReplyMarkup',{
          chat_id:ref.chatId,
          message_id:ref.messageId,
          reply_markup:{inline_keyboard:[]},
        });
        if(result?.response?.ok && result?.data?.ok) cleared+=1;
        else {
          failed+=1;
          console.warn('Telegram screenshot moderation keyboard removal failed:',{
            chatId:ref.chatId,messageId:ref.messageId,
            status:result?.response?.status||null,
            description:result?.data?.description||'Telegram rejected editMessageReplyMarkup',
          });
        }
      }catch(error){
        failed+=1;
        console.warn('Telegram screenshot moderation keyboard removal error:',{
          chatId:ref.chatId,messageId:ref.messageId,
          error:String(error?.message||error),
        });
      }
    }
    return {attempted:refs.length,cleared,failed};
  }

  async function deleteScreenshotMediaMessages(env,screenshotId) {
    const id=String(screenshotId||'').trim();
    if(!id)return {attempted:0,deleted:0,failed:0};
    const rows=await env.DB.prepare(`
      SELECT chat_id,message_id,kind
      FROM screenshot_media_messages
      WHERE screenshot_id=?
      ORDER BY created_at ASC,chat_id ASC,message_id ASC
    `).bind(id).all();
    const result=await attemptTelegramScreenshotMessageDeletes(env,(rows.results||[]).map(row=>({
      chatId:row.chat_id,messageId:row.message_id,kind:row.kind,
    })));
    // Keep references for messages Telegram did not confirm deleting. This allows
    // diagnostics/manual recovery to distinguish stale external media from cleanup success.
    let pointerCleanupFailures=0;
    for(const ref of result.deletedRefs){
      try{
        await env.DB.prepare(`DELETE FROM screenshot_media_messages
          WHERE screenshot_id=? AND chat_id=? AND message_id=?`).bind(id,ref.chatId,ref.messageId).run();
      }catch(error){
        pointerCleanupFailures+=1;
        console.warn('Screenshot media pointer cleanup failed:',{
          screenshotId:id,chatId:ref.chatId,messageId:ref.messageId,
          error:String(error?.message||error),
        });
      }
    }
    return {attempted:result.attempted,deleted:result.deleted,failed:result.failed+pointerCleanupFailures};
  }

  async function deleteScreenshotMediaForAuthor(env,telegramId) {
    const tid=Number(telegramId);
    if(!Number.isSafeInteger(tid)||tid<=0) return {attempted:0,deleted:0,failed:0};
    const rows=await env.DB.prepare('SELECT id FROM screenshots WHERE telegram_id=? ORDER BY created_at,id').bind(tid).all();
    const totals={attempted:0,deleted:0,failed:0};
    for(const row of rows.results||[]){
      try{
        const result=await deleteScreenshotMediaMessages(env,row.id);
        totals.attempted+=result.attempted;
        totals.deleted+=result.deleted;
        totals.failed+=result.failed;
      }catch(error){
        totals.failed+=1;
        console.warn('Screenshot media cleanup failed for account-owned screenshot:',{
          screenshotId:row.id,error:String(error?.message||error),
        });
      }
    }
    return totals;
  }

  async function deleteScreenshotMediaForTerritory(env,territoryId) {
    const id=String(territoryId||'').trim();
    if(!id)return {attempted:0,deleted:0,failed:0};
    const rows=await env.DB.prepare('SELECT id FROM screenshots WHERE territory_id=? ORDER BY created_at,id').bind(id).all();
    const totals={attempted:0,deleted:0,failed:0};
    for(const row of rows.results||[]){
      try{
        const result=await deleteScreenshotMediaMessages(env,row.id);
        totals.attempted+=result.attempted;
        totals.deleted+=result.deleted;
        totals.failed+=result.failed;
      }catch(error){
        totals.failed+=1;
        console.warn('Screenshot media cleanup failed for account-owned screenshot:',{
          screenshotId:row.id,error:String(error?.message||error),
        });
      }
    }
    return totals;
  }

  async function deleteScreenshotMediaForIds(env, screenshotIds = []) {
    const ids=[...new Set((Array.isArray(screenshotIds)?screenshotIds:[]).map(value=>String(value||'').trim()).filter(Boolean))];
    const totals={attempted:0,deleted:0,failed:0};
    for(const id of ids){
      try{
        const result=await deleteScreenshotMediaMessages(env,id);
        totals.attempted+=result.attempted;
        totals.deleted+=result.deleted;
        totals.failed+=result.failed;
      }catch(error){
        totals.failed+=1;
        console.warn('Screenshot media cleanup failed for screenshot ID batch:',{
          screenshotId:id,error:String(error?.message||error),
        });
      }
    }
    return totals;
  }

  return {
    saveScreenshotWithMediaMessages,
    deleteTelegramScreenshotMessages,
    deleteScreenshotMediaMessages,
    removeScreenshotModerationButtons,
    deleteScreenshotMediaForAuthor,
    deleteScreenshotMediaForTerritory,
    deleteScreenshotMediaForIds,
  };
}
