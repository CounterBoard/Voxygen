export function createTelegramNotificationsService({
  ensureUserPreferenceTables,
  isTerritoryManager,
  getTerritoryManagerRows,
  telegram,
  telegramMultipart,
  escapeHtml,
  formatTelegramNickname,
} = {}) {
async function isAccountDeletionLocked(env, telegramId) {
  const uid = Number(telegramId || 0);
  if (!Number.isSafeInteger(uid) || uid <= 0) return true;
  const lock = await env.DB.prepare(`SELECT 1 AS locked FROM account_deletion_locks WHERE telegram_id=? LIMIT 1`).bind(uid).first();
  return Boolean(lock);
}

async function shouldReceiveTerritoryNotification(env, territoryId, telegramId) {
  const uid = Number(telegramId || 0), tid = String(territoryId || '').trim();
  if (!uid || !tid) return false;
  await ensureUserPreferenceTables(env);
  if (await isAccountDeletionLocked(env, uid)) return false;
  const explicit = await env.DB.prepare(`SELECT enabled FROM territory_notification_preferences WHERE telegram_id=? AND territory_id=? LIMIT 1`).bind(uid, tid).first();
  if (explicit) return Number(explicit.enabled) === 1;
  if (await isTerritoryManager(env, tid, uid)) return true;
  // No explicit preference: ordinary residents are opted out by default.
  return false;
}

async function sendTerritoryNotificationToUser(env, territoryId, telegramId, text, options = {}) {
  if (!(await shouldReceiveTerritoryNotification(env, territoryId, telegramId))) return false;
  try {
    const result = await telegram(env, 'sendMessage', { chat_id: Number(telegramId), text, parse_mode: options.parse_mode || 'HTML', reply_markup: options.reply_markup });
    const delivered = Boolean(result.response.ok && result.data?.ok);
    if (!delivered) console.error('Territory notification rejected by Telegram:', territoryId, telegramId, result.data?.error_code || result.response.status, result.data?.description || '');
    return delivered;
  } catch (error) {
    console.error('Territory notification error:', territoryId, telegramId, error);
    return false;
  }
}

async function notifyTerritoryManagers(env, territoryId, text, excludeId = null, options = {}) {
  // Voting notices carry manager-only buttons. Other territory activity notices are
  // available to residents too, according to their per-territory preference.
  const recipients = new Map();
  for (const manager of await getTerritoryManagerRows(env, territoryId)) {
    recipients.set(String(manager.telegram_id), { telegram_id: Number(manager.telegram_id), manager: true });
  }
  if (!options.reply_markup && !options.managersOnly) {
    const residents = await env.DB.prepare(`SELECT telegram_id FROM city_memberships WHERE territory_id=?`).bind(String(territoryId)).all();
    for (const resident of residents.results || []) {
      if (!recipients.has(String(resident.telegram_id))) recipients.set(String(resident.telegram_id), { telegram_id: Number(resident.telegram_id), manager: false });
    }
  }
  for (const recipient of recipients.values()) {
    if (excludeId !== null && excludeId !== undefined && String(recipient.telegram_id) === String(excludeId)) continue;
    if (!(await shouldReceiveTerritoryNotification(env, territoryId, recipient.telegram_id))) continue;
    try {
      const result = await telegram(env, 'sendMessage', { chat_id: recipient.telegram_id, text, parse_mode: options.parse_mode || 'HTML', reply_markup: options.reply_markup });
      if (!result.response.ok || !result.data?.ok) console.error('Territory notification rejected by Telegram:', territoryId, recipient.telegram_id, result.data?.error_code || result.response.status, result.data?.description || '');
    } catch (error) { console.error('Territory notification error:', territoryId, recipient.telegram_id, error); }
  }
}

async function notifyTerritoryPhoto(env, territoryId, photo, caption, excludeId = null, options = {}) {
  // Photo activity uses the same manager/resident preference rules as text
  // notices, but delivers the image and caption as one Telegram message.
  const recipients = new Map();
  if (!options.residentsOnly) {
    try {
      for (const manager of await getTerritoryManagerRows(env, territoryId)) {
        recipients.set(String(manager.telegram_id), { telegram_id: Number(manager.telegram_id), manager: true });
      }
    } catch (error) {
      console.error('Territory photo manager recipient lookup failed:', territoryId, error);
    }
  }
  if (!options.managersOnly) {
    try {
      const residents = await env.DB.prepare(`SELECT telegram_id FROM city_memberships WHERE territory_id=?`).bind(String(territoryId)).all();
      for (const resident of residents.results || []) {
        if (!recipients.has(String(resident.telegram_id))) recipients.set(String(resident.telegram_id), { telegram_id: Number(resident.telegram_id), manager: false });
      }
    } catch (error) {
      console.error('Territory photo resident recipient lookup failed:', territoryId, error);
    }
  }
  let delivered = 0;
  for (const recipient of recipients.values()) {
    if (excludeId !== null && excludeId !== undefined && String(recipient.telegram_id) === String(excludeId)) continue;
    try {
      if (!(await shouldReceiveTerritoryNotification(env, territoryId, recipient.telegram_id))) continue;
      let result;
      if (typeof photo === 'string') {
        result = await telegram(env, 'sendPhoto', {
          chat_id: recipient.telegram_id,
          photo: photo.trim(),
          caption: String(caption || ''),
          parse_mode: options.parse_mode || 'HTML',
        });
      } else {
        const form = new FormData();
        form.append('chat_id', String(recipient.telegram_id));
        form.append('photo', photo, options.filename || 'screenshot.jpg');
        if (caption) form.append('caption', String(caption));
        if (options.parse_mode) form.append('parse_mode', String(options.parse_mode));
        result = await telegramMultipart(env, 'sendPhoto', form);
      }
      if (result.response.ok && result.data?.ok) delivered += 1;
      else console.error('Territory photo notification rejected by Telegram:', territoryId, recipient.telegram_id, result.data?.error_code || result.response.status, result.data?.description || '');
    } catch (error) {
      console.error('Territory photo notification error:', territoryId, recipient.telegram_id, error);
    }
  }
  return delivered;
}

async function notifyTerritoryManagersDirect(env, territoryId, text) {
  // Membership changes are important ownership updates. Notify every current
  // founder/mayor directly instead of relying on resident broadcast preferences,
  // but never send to an account whose deletion cleanup has started.
  await ensureUserPreferenceTables(env);
  let managers = [];
  try {
    managers = await getTerritoryManagerRows(env, territoryId);
  } catch (error) {
    console.error('Territory manager membership recipient lookup failed:', territoryId, error);
    return;
  }
  for (const manager of managers) {
    const chatId = Number(manager.telegram_id || 0);
    if (!chatId || await isAccountDeletionLocked(env, chatId)) continue;
    try {
      const result = await telegram(env, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML' });
      if (!result.response.ok || !result.data?.ok) {
        console.error('Territory manager membership notification failed:', territoryId, chatId, result.data);
      }
    } catch (error) {
      console.error('Territory manager membership notification error:', territoryId, chatId, error);
    }
  }
}

async function notifyBankerOfPurchase(env, details) {
  const chatId = String(env.BANKER_TELEGRAM_ID || '').trim();
  if (!chatId) return;
  const buyerName = String(details?.buyerNickname || '').trim() || 'Ник не указан';
  const buyerContact = details?.buyerUsername
    ? `@${String(details.buyerUsername).replace(/^@+/, '')}`
    : `Telegram ID: ${Number(details?.buyerTelegramId || 0)}`;
  const paymentSource = details?.territoryName
    ? `Казна территории: ${escapeHtml(details.territoryName)}`
    : 'Личный баланс';
  const text = [
    '🛍 <b>Новая покупка в Voxygen</b>',
    '',
    `👤 Покупатель: ${formatTelegramNickname(buyerName)}`,
    `📨 ${escapeHtml(buyerContact)}`,
    `🎨 Визуал: <b>${escapeHtml(details?.itemName || 'Без названия')}</b>`,
    `💎 Стоимость: <b>${Number(details?.price || 0)} сц</b>`,
    `💳 Оплата: ${paymentSource}`,
  ].join('\n');
  try {
    const result = await telegram(env, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML' });
    if (!result.response.ok || !result.data?.ok) {
      console.error('Banker purchase notification failed:', result.data);
    }
  } catch (error) {
    // A Telegram notification failure must never roll back a completed purchase.
    console.error('Banker purchase notification error:', error);
  }
}


// v9: active territorial rights are derived only from the current Telegram ID; identity transfers must move owner/manager/currency relations atomically.

  return {
    shouldReceiveTerritoryNotification,
    sendTerritoryNotificationToUser,
    notifyTerritoryManagers,
    notifyTerritoryPhoto,
    notifyTerritoryManagersDirect,
    notifyBankerOfPurchase,
  };
}
