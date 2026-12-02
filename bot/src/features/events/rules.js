export function createEventRules({ normalizeUserTimezone } = {}) {
  function addUtcCalendarMonths(timestamp,months=2){
    const date=new Date(Number(timestamp));
    if(!Number.isFinite(date.getTime())||!Number.isInteger(months))return NaN;
    const day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+months);
    const lastDay=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
    date.setUTCDate(Math.min(day,lastDay));return date.getTime();
  }
  function eventDateExceedsTwoMonths(eventAt,now=Date.now()){
    return Number(eventAt)>addUtcCalendarMonths(now,2);
  }
  function calculateDiscountedPrice(price,percent){
    const base=Number(price),discount=Math.max(0,Math.min(100,Math.floor(Number(percent)||0)));
    if(!Number.isSafeInteger(base)||base<0)return NaN;
    return discount>0?Math.max(0,Math.round(base*(100-discount)/100)):base;
  }
  
  function validateEventBody(body, { partial = false } = {}) {
    const out = {};
    if (!partial || body.title !== undefined) out.title = String(body?.title || '').trim();
    if (!partial || body.territoryId !== undefined) out.territoryId = String(body?.territoryId || '').trim() || null;
    if (!partial || body.place !== undefined) out.place = String(body?.place || '').trim();
    if (!partial || body.eventAt !== undefined) out.eventAt = Number(body?.eventAt);
    if (!partial || body.coords !== undefined) out.coords = String(body?.coords || '').trim();
    if (!partial || body.description !== undefined) out.description = String(body?.description || '').trim();
    if (!partial || body.imageData !== undefined) out.imageData = String(body?.imageData || '').trim() || null;
    if (!partial || body.pageUrl !== undefined) out.pageUrl = String(body?.pageUrl || '').trim() || null;
    if (!partial || body.eventTimezone !== undefined) out.eventTimezone = String(body?.eventTimezone || 'UTC').trim() || 'UTC';
    if (out.title !== undefined && (!out.title || out.title.length > 160)) return { error: 'Название события должно содержать 1–160 символов' };
    if (out.place !== undefined && out.place.length > 200) return { error: 'Место проведения не должно превышать 200 символов' };
    const validationNow=Date.now();
    if (out.eventAt !== undefined && (!Number.isSafeInteger(out.eventAt) || ((!partial || body?.eventAt !== undefined) && out.eventAt <= validationNow))) return { error: 'Укажите дату и время в будущем' };
    if (out.eventAt !== undefined && eventDateExceedsTwoMonths(out.eventAt,validationNow)) return { error: 'Создавать ивенты можно максимум за 2 месяца до начала' };
    if (out.coords !== undefined && out.coords.length > 180) return { error: 'Координаты слишком длинные' };
    if (out.description !== undefined && out.description.length > 542) return { error: 'Описание ивента не должно превышать 542 символа' };
    if (out.imageData && (!/^data:image\/(?:png|jpeg|webp);base64,/i.test(out.imageData) || out.imageData.length > 1_500_000)) return { error: 'Изображение должно быть PNG, JPG или WebP размером до 1,1 МБ' };
    if (out.pageUrl && (out.pageUrl.length > 1000 || !/^https?:\/\//i.test(out.pageUrl))) return { error: 'Ссылка должна начинаться с http:// или https://' };
    if (out.eventTimezone !== undefined && out.eventTimezone.length > 80) return { error: 'Часовой пояс указан некорректно' };
    if (out.eventTimezone !== undefined) {
      const rawZone=out.eventTimezone.replace(/^UTC/i,'').trim();
      const offsetMatch=rawZone.match(/^([+-])(\d{1,2})(?::(\d{2}))?$/);
      if(offsetMatch){
        const sign=offsetMatch[1],hours=Number(offsetMatch[2]),minutes=Number(offsetMatch[3]||0),maxHours=sign==='-'?12:14;
        if(hours>maxHours||minutes>=60||minutes%15!==0||(hours===14&&(sign!=='+'||minutes!==0))||(sign==='-'&&hours===12&&minutes!==0))return {error:'Часовой пояс указан некорректно'};
        out.eventTimezone=normalizeUserTimezone(out.eventTimezone);
      } else {
        try { new Intl.DateTimeFormat('ru-RU', { timeZone: out.eventTimezone }).format(new Date()); }
        catch { return { error: 'Часовой пояс указан некорректно' }; }
      }
    }
    if (out.territoryId) {
      // checked in create/update route as part of the DB operation
    }
    return { value: out };
  }

  return {
    addUtcCalendarMonths,
    eventDateExceedsTwoMonths,
    calculateDiscountedPrice,
    validateEventBody,
  };
}
