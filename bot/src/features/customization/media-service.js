function decodePngDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:image\/png;base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) return null;
  try {
    const binary = atob(match[1].replace(/\s/g, ""));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 24 || !signature.every((value, index) => bytes[index] === value)) return null;
    return bytes;
  } catch {
    return null;
  }
}

function mediaError(message, status = 500) {
  const error = new Error(message);
  error.status = status;
  error.publicMessage = message;
  return error;
}

export function createCustomizationMediaService({
  ensureWorldTables,
  telegramMultipart,
  telegram,
  telegramFile,
  withCors = response => response,
} = {}) {
  async function uploadCustomizationItemDocument(env, itemId, dataUrl) {
    const bytes = decodePngDataUrl(dataUrl);
    if (!bytes) throw mediaError("Изображение должно быть корректным PNG", 415);
    if (bytes.byteLength > 900_000) throw mediaError("Изображение слишком большое", 413);

    const chatId = String(env.SCREENSHOT_STORAGE_CHAT_ID || "").trim();
    if (!chatId) throw mediaError("Хранилище визуалов не настроено", 503);

    const fileName = `visual-${String(itemId).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100) || "item"}.png`;
    const form = new FormData();
    form.append("chat_id", chatId);
    form.append("document", new Blob([bytes], { type: "image/png" }), fileName);

    const stored = await telegramMultipart(env, "sendDocument", form);
    const document = stored.data?.result?.document;
    const messageId = Number(stored.data?.result?.message_id);
    if (!stored.response?.ok || !stored.data?.ok || !document?.file_id ||
        !Number.isSafeInteger(messageId) || messageId <= 0) {
      console.error("Customization visual Telegram document upload failed:",
        stored.data?.error_code || stored.response?.status,
        stored.data?.description || "Telegram did not return reusable document/message identifiers");
      throw mediaError("Не удалось сохранить изображение визуала в Telegram", 502);
    }

    return {
      file_id: String(document.file_id),
      file_unique_id: document.file_unique_id ? String(document.file_unique_id) : null,
      chat_id: chatId,
      message_id: messageId,
      mime_type: "image/png",
      file_name: fileName,
      file_size: Number(document.file_size) || bytes.byteLength,
      created_at: Date.now(),
    };
  }

  async function serveCustomizationItemImage(request, env, itemId) {
    const startedAt = Date.now();
    try {
      const id = String(itemId || "").trim();
      if (!id || id.length > 160) return withCors(new Response("Not found", { status: 404 }));
      await ensureWorldTables?.(env);

      const row = await env.DB.prepare(`
        SELECT file_id,mime_type,file_size
        FROM customization_item_media
        WHERE item_id=?
        LIMIT 1
      `).bind(id).first();
      if (!row?.file_id || row.mime_type !== "image/png") {
        return withCors(new Response("Not found", {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        }));
      }

      const fileInfo = await telegram(env, "getFile", { file_id: row.file_id });
      const filePath = String(fileInfo.data?.result?.file_path || "");
      if (!fileInfo.response?.ok || !fileInfo.data?.ok || !filePath) {
        throw new Error("Telegram did not return a file path for the visual document");
      }

      const download = await telegramFile(env, filePath);
      if (!download?.ok) throw new Error("Telegram visual document download failed");
      const bytes = await download.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 10_000_000) {
        throw new Error("Telegram visual document has an invalid size");
      }

      return withCors(new Response(bytes, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Content-Length": String(bytes.byteLength),
          "Cache-Control": "public, max-age=300",
          "X-Content-Type-Options": "nosniff",
          "Server-Timing": `customization-image;dur=${Math.max(0, Date.now() - startedAt)}`,
        },
      }));
    } catch (error) {
      console.error(JSON.stringify({
        event: "customization_image_failed",
        code: "IMAGE_READ_FAILED",
      }));
      return withCors(new Response("Image unavailable", {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
          "Server-Timing": `customization-image;dur=${Math.max(0, Date.now() - startedAt)}`,
        },
      }));
    }
  }

  return { uploadCustomizationItemDocument, serveCustomizationItemImage };
}
