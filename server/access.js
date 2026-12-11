'use strict';
/**
 * Access-check hook.
 *
 * STEP 1 (now): fully open — everyone with the link may play. checkAccess() always allows.
 *
 * STEP 2 (later): gate by Telegram channel subscription. Plan:
 *   1. Client sends Telegram.WebApp.initData in the `X-Telegram-Init-Data` header
 *      (already done by public/js/api.js whenever the game runs inside a Telegram Mini App).
 *   2. Here: validate initData HMAC with the bot token
 *      (secret = HMAC_SHA256("WebAppData", BOT_TOKEN); hash = HMAC_SHA256(secret, data_check_string)),
 *      check auth_date freshness, extract user.id.
 *   3. Call https://api.telegram.org/bot<TOKEN>/getChatMember?chat_id=<CHANNEL>&user_id=<id>
 *      and allow status in {creator, administrator, member} (cache result for a few minutes).
 *   4. Return {ok:false, status:403, reason:'not_subscribed', channelLink} otherwise; the client
 *      then shows a "subscribe to the channel" screen.
 * Required for step 2: TELEGRAM_BOT_TOKEN, TELEGRAM_CHANNEL_ID (@name or -100…), the bot added as
 * channel admin, and launching the game as a Telegram Mini App (BotFather /newapp or menu button)
 * so that initData exists.
 *
 * @param {import('http').IncomingMessage} req
 * @param {{scope: 'static'|'api'|'score'}} ctx
 * @returns {Promise<{ok: boolean, status?: number, reason?: string, user?: object}>}
 */
async function checkAccess(req, ctx) {
  void req; void ctx;
  return { ok: true, user: null };
}

module.exports = { checkAccess };
