const WORLD_MAP_MAX_BYTES = 90_000_000;
const GITHUB_API_TIMEOUT_MS = 10_000;
const GITHUB_ASSET_UPLOAD_TIMEOUT_MS = 120_000;
const SUPPORTED_MAP_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAP_PIPELINE_REPOSITORY = 'CounterBoard/Voxygen-map-assets';

export function createWorldMapPublishService({
  requireMainInspector,
  cleanupLegacyMapStorage,
  json,
  invalidateMapSettingsCache,
} = {}) {
async function saveMapSettings(request, env, requestId = null) {
  const startedAt = Date.now();
  let stage = 'authorization';
  const diagnostic = (event, fields = {}) => {
    console.error(JSON.stringify({
      event,
      requestId: requestId || null,
      route: '/api/map',
      stage,
      elapsedMs: Date.now() - startedAt,
      ...fields,
    }));
  };
  const parseGithubResponse = async response => {
    const raw = await response.text().catch(() => '');
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch {}
    const message = typeof payload?.message === 'string' ? payload.message.slice(0, 500) : null;
    const errors = Array.isArray(payload?.errors)
      ? payload.errors.slice(0, 5).map(item => {
          if (typeof item === 'string') return item.slice(0, 250);
          if (!item || typeof item !== 'object') return String(item).slice(0, 250);
          return {
            resource: typeof item.resource === 'string' ? item.resource.slice(0, 80) : undefined,
            field: typeof item.field === 'string' ? item.field.slice(0, 80) : undefined,
            code: typeof item.code === 'string' ? item.code.slice(0, 80) : undefined,
            message: typeof item.message === 'string' ? item.message.slice(0, 250) : undefined,
          };
        })
      : null;
    return { payload, diagnostic: {
      status: response.status,
      githubRequestId: response.headers.get('X-GitHub-Request-Id'),
      contentType: response.headers.get('Content-Type'),
      message,
      errors,
    } };
  };

  try {
    const auth = await requireMainInspector(request, env);
    if (auth.error) {
      diagnostic('world_map_save_authorization_rejected', { status: auth.error.status || 403 });
      return auth.error;
    }

    stage = 'd1_legacy_cleanup';
    await cleanupLegacyMapStorage(env);

    stage = 'validate_upload';
    const contentType = String(request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!SUPPORTED_MAP_TYPES.has(contentType)) return json({ ok: false, error: 'Поддерживаются только PNG, JPG и WebP.' }, 415);

    // Content-Length is not consistently exposed for browser streams. The client
    // sends X-Map-Size from File.size; FixedLengthStream then enforces that size
    // while forwarding the upload without buffering the whole image in memory.
    const contentLengthHeader = Number(request.headers.get('Content-Length') || 0);
    const declaredSize = Number(request.headers.get('X-Map-Size') || contentLengthHeader || 0);
    if (!Number.isSafeInteger(declaredSize) || declaredSize <= 0) {
      return json({ ok: false, error: 'Не удалось определить размер файла. Повторите загрузку.' }, 411);
    }
    if (contentLengthHeader > 0 && contentLengthHeader !== declaredSize) {
      return json({ ok: false, error: 'Размер загружаемого файла не совпадает с указанным размером.' }, 400);
    }
    if (declaredSize > WORLD_MAP_MAX_BYTES) return json({ ok: false, error: 'Размер карты превышает 90 МБ.' }, 413);
    if (!request.body) return json({ ok: false, error: 'Файл карты не передан.' }, 400);

    const token = String(env.GITHUB_TOKEN || '').trim();
    const pipelineToken = String(env.MAP_PIPELINE_GITHUB_TOKEN || '').trim();
    const owner = String(env.GITHUB_OWNER || '').trim();
    const repo = String(env.GITHUB_REPO || '').trim();
    const tag = String(env.GITHUB_RELEASE_TAG || 'world-map').trim();
    if (!token || !owner || !repo) {
      diagnostic('world_map_save_github_configuration_missing', {
        hasToken: !!token, hasOwner: !!owner, hasRepo: !!repo, releaseTag: tag,
      });
      return json({ ok: false, error: 'GitHub не настроен: проверьте Worker secrets GITHUB_TOKEN и переменные GITHUB_OWNER, GITHUB_REPO.' }, 503);
    }
    if (!pipelineToken) {
      diagnostic('world_map_pipeline_configuration_missing', { repository: MAP_PIPELINE_REPOSITORY });
      return json({ ok: false, error: 'Не настроена автоматическая обработка карты. Добавьте в основной Worker secret MAP_PIPELINE_GITHUB_TOKEN с правом Actions: write для CounterBoard/Voxygen-map-assets.' }, 503);
    }

    const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.split('/')[1];
    const assetName = `voxygen-world-map-${Date.now()}.${extension}`;
    const ghHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Voxygen-Map-Storage/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const repositoryPath = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

    stage = 'github_release_lookup';
    diagnostic('world_map_save_started', { size: declaredSize, contentType, releaseTag: tag });
    const releaseResponse = await fetch(`${repositoryPath}/releases/tags/${encodeURIComponent(tag)}`, { headers: ghHeaders, signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS) });
    const releaseResult = await parseGithubResponse(releaseResponse);
    const release = releaseResult.payload;
    if (!releaseResponse.ok || !release?.id || !release?.upload_url) {
      diagnostic('github_map_release_lookup_failed', {
        ...releaseResult.diagnostic,
        repository: `${owner}/${repo}`,
        releaseTag: tag,
      });
      if (releaseResponse.status === 404) {
        return json({ ok: false, error: `GitHub Release «${tag}» не найден или недоступен токену. Проверьте репозиторий ${owner}/${repo} и GITHUB_TOKEN.` }, 502);
      }
      const reason = releaseResponse.status === 403
        ? 'GitHub запретил доступ. Проверьте GITHUB_TOKEN и разрешение Contents: write для репозитория.'
        : `GitHub не вернул нужный Release (HTTP ${releaseResponse.status}).`;
      return json({ ok: false, error: reason }, 502);
    }

    stage = 'github_asset_upload';
    const uploadUrl = release.upload_url.replace(/\{[^}]+\}$/, '') + `?name=${encodeURIComponent(assetName)}`;
    const fixedLengthBody = new FixedLengthStream(declaredSize);
    const uploadPromise = fetch(uploadUrl, {
      method: 'POST',
      headers: { ...ghHeaders, 'Content-Type': contentType },
      body: fixedLengthBody.readable,
      signal: AbortSignal.timeout(GITHUB_ASSET_UPLOAD_TIMEOUT_MS),
    }).then(response => ({ response }), error => ({ error }));
    const pipePromise = request.body.pipeTo(fixedLengthBody.writable)
      .then(() => ({ ok: true }), error => ({ error }));
    const [uploadResult, pipeResult] = await Promise.all([uploadPromise, pipePromise]);

    if (pipeResult.error) {
      stage = 'client_to_github_stream';
      diagnostic('github_map_asset_stream_failed', {
        errorType: String(pipeResult.error?.name || 'Error').slice(0, 60),
        message: String(pipeResult.error?.message || pipeResult.error).slice(0, 500),
      });
      return json({ ok: false, error: 'Передача файла карты в GitHub прервалась. Проверьте соединение и повторите загрузку.' }, 502);
    }
    if (uploadResult.error) {
      stage = 'github_asset_upload';
      diagnostic('github_map_asset_request_failed', {
        errorType: String(uploadResult.error?.name || 'Error').slice(0, 60),
        message: String(uploadResult.error?.message || uploadResult.error).slice(0, 500),
      });
      return json({ ok: false, error: 'Не удалось связаться с GitHub при загрузке карты. Повторите попытку.' }, 502);
    }

    const uploadResponse = uploadResult.response;
    const uploadResponseResult = await parseGithubResponse(uploadResponse);
    const asset = uploadResponseResult.payload;
    if (!uploadResponse.ok || !asset?.browser_download_url) {
      diagnostic('github_map_asset_upload_failed', uploadResponseResult.diagnostic);
      const reason = uploadResponse.status === 403
        ? 'GitHub отклонил загрузку. Проверьте GITHUB_TOKEN и разрешение Contents: write для выбранного репозитория.'
        : uploadResponse.status === 422
          ? 'GitHub не принял файл. Повторите загрузку; возможно, имя файла уже занято.'
          : `GitHub отклонил загрузку карты (HTTP ${uploadResponse.status}).`;
      return json({ ok: false, error: reason }, 502);
    }

    const uploadedType = SUPPORTED_MAP_TYPES.has(String(asset.content_type || '').toLowerCase())
      ? String(asset.content_type).toLowerCase()
      : contentType;

    const mapVersion = assetName.replace(/\.[^.]+$/, '');
    stage = 'dispatch_map_pipeline';
    const pipelineHeaders = {
      Authorization: `Bearer ${pipelineToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Voxygen-Map-Pipeline/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    };
    const dispatchResponse = await fetch(`https://api.github.com/repos/${MAP_PIPELINE_REPOSITORY}/actions/workflows/publish-map.yml/dispatches`, {
      method: 'POST',
      headers: pipelineHeaders,
      body: JSON.stringify({
        ref: 'main',
        inputs: { image_url: asset.browser_download_url, map_version: mapVersion },
      }),
      signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS),
    });
    if (dispatchResponse.status !== 204) {
      const dispatchResult = await parseGithubResponse(dispatchResponse);
      diagnostic('world_map_pipeline_dispatch_failed', {
        ...dispatchResult.diagnostic,
        repository: MAP_PIPELINE_REPOSITORY,
        mapVersion,
      });
      const reason = dispatchResponse.status === 401 || dispatchResponse.status === 403
        ? 'GitHub не разрешил запустить обработку. Проверьте secret MAP_PIPELINE_GITHUB_TOKEN и разрешение Actions: write для Voxygen-map-assets.'
        : `Не удалось запустить обработку карты в GitHub Actions (HTTP ${dispatchResponse.status}).`;
      return json({ ok: false, error: reason }, 502);
    }

    stage = 'd1_save_github_asset_url';
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO app_settings(key,value,updated_at) VALUES('world_map_github_url',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`).bind(asset.browser_download_url, Date.now()),
      env.DB.prepare(`INSERT INTO app_settings(key,value,updated_at) VALUES('world_map_github_content_type',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`).bind(uploadedType, Date.now()),
      env.DB.prepare(`DELETE FROM app_settings WHERE key IN ('world_map_object_key','vox_map_image','jorick_map_image')`),
    ]);

    stage = 'github_old_asset_cleanup';
    // This repository is dedicated to the world map: keep the new and recent
    // source assets for queued builds, then remove expired old map assets.
    const sourceAssetRetentionMs = 48 * 60 * 60 * 1000;
    const sourceAssetCleanupBefore = Date.now() - sourceAssetRetentionMs;
    const oldImageAssets = (Array.isArray(release.assets) ? release.assets : []).filter(item => {
      if (!item?.id || Number(item.id) === Number(asset.id)) return false;
      const createdAt = Date.parse(String(item.created_at || ''));
      // Keep recent uploads long enough for queued GitHub Actions jobs to download
      // their immutable source asset before a subsequent upload triggers cleanup.
      if (!Number.isFinite(createdAt) || createdAt >= sourceAssetCleanupBefore) return false;
      const name = String(item.name || '').toLowerCase();
      const mediaType = String(item.content_type || '').toLowerCase();
      return mediaType.startsWith('image/') || /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(name);
    });
    const cleanupResults = await Promise.allSettled(oldImageAssets.map(async previousAsset => {
      const response = await fetch(`${repositoryPath}/releases/assets/${previousAsset.id}`, { method: 'DELETE', headers: ghHeaders, signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS) });
      if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`);
    }));
    cleanupResults.forEach((result, index) => {
      if (result.status === 'rejected') {
        diagnostic('github_old_map_asset_cleanup_failed', {
          assetId: oldImageAssets[index]?.id,
          error: String(result.reason?.message || result.reason).slice(0, 250),
        });
      }
    });

    invalidateMapSettingsCache(env);
    diagnostic('world_map_save_completed', {
      size: declaredSize,
      githubAssetId: asset.id,
      mapVersion,
      pipeline: 'dispatched',
      removedOldImages: cleanupResults.filter(result => result.status === 'fulfilled').length,
      failedOldImageRemovals: cleanupResults.filter(result => result.status === 'rejected').length,
    });
    return json({ ok: true, size: declaredSize, storage: 'github-releases', mapVersion, processing: 'queued', removedOldImages: cleanupResults.filter(result => result.status === 'fulfilled').length });
  } catch (error) {
    diagnostic('world_map_save_unhandled_failure', {
      errorType: String(error?.name || 'Error').slice(0, 60),
      message: String(error?.message || error).slice(0, 500),
    });
    return json({ ok: false, error: 'Не удалось сохранить карту в GitHub Releases. Проверьте журнал Worker по requestId и этапу ошибки.' }, 500);
  }
}

  return { saveMapSettings };
}
