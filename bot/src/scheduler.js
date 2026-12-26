export function createScheduledHandler({
  deliverEventReminders,
  purgeExpiredEvents,
  expireManagerChangeRequests,
  cleanupExpiredStorageRows,
  deliverPendingInviteNotifications,
} = {}) {
  return async function scheduled(controller, env, ctx) {
    
        const now=Number(controller?.scheduledTime || Date.now());
        let scheduledError=null;
        try {
          const result=await deliverEventReminders(env, now);
          console.log(JSON.stringify({event:'event_reminder_cron_completed',processed:Number(result?.processed||0),cron:String(controller?.cron||'unknown')}));
        } catch (error) {
          scheduledError=error;
          console.error(JSON.stringify({ event: 'event_reminder_cron_failed', code: 'SCHEDULED_HANDLER_FAILED', message:String(error?.message||error).slice(0,180) }));
        }
        try {
          const deleted=await purgeExpiredEvents(env,now);
          if(deleted)console.log(JSON.stringify({event:'expired_events_purged',count:deleted}));
        } catch (error) {
          console.error(JSON.stringify({event:'expired_events_purge_failed',code:'EVENT_PURGE_FAILED',message:String(error?.message||error).slice(0,180)}));
          scheduledError=scheduledError||error;
        }
        try {
          const finalized=await expireManagerChangeRequests(env,now);
          if(finalized)console.log(JSON.stringify({event:'manager_change_requests_expired',count:finalized}));
        } catch (error) {
          console.error(JSON.stringify({event:'manager_change_expiry_failed',code:'MANAGER_CHANGE_EXPIRY_FAILED',message:String(error?.message||error).slice(0,180)}));
          scheduledError=scheduledError||error;
        }
        try {
          if(cleanupExpiredStorageRows){
            const result=await cleanupExpiredStorageRows(env,now);
            if(result?.total)console.log(JSON.stringify({event:'storage_lifecycle_cleanup_completed',...result.deleted}));
          }
        } catch (error) {
          console.error(JSON.stringify({event:'storage_lifecycle_cleanup_failed',code:'STORAGE_LIFECYCLE_CLEANUP_FAILED',message:String(error?.message||error).slice(0,180)}));
          scheduledError=scheduledError||error;
        }
        try {
          const result=await deliverPendingInviteNotifications(env);
          if(result.delivered)console.log(JSON.stringify({event:'pending_invite_notifications_delivered',count:result.delivered,scanned:result.scanned}));
        } catch (error) {
          console.error(JSON.stringify({event:'pending_invite_notification_retry_failed',code:'INVITE_NOTIFICATION_RETRY_FAILED',message:String(error?.message||error).slice(0,180)}));
          scheduledError=scheduledError||error;
        }
        if(scheduledError)throw scheduledError;
  };
}
