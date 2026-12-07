import React, { useEffect, useState } from 'react';
import { API_BASE } from '../../config/api.js';
import { getBannerGradient, getRandomBannerGradientId } from '../../../shared/customization-visuals.js';
import { ColorDot, VISUAL_COLORS } from '../customization/VisualColorPicker.jsx';
import { TerritoryAwardIcon } from '../territory-awards/TelegramSticker.jsx';

function GovernmentTerritoryAppearanceCard({ territory, initData, onChanged, ui = {} }) {
  const { apiErrorMessage, safeCaughtError, MinecraftText } = ui;
  const [appearance, setAppearance] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bannerSaving, setBannerSaving] = useState(false);
  const [busyAwardId, setBusyAwardId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    try {
      setLoading(true);
      setError('');
      const response = await fetch(`${API_BASE}/api/customization?scope=profile&territoryId=${encodeURIComponent(territory.id)}`, {
        headers: { 'X-Telegram-Init-Data': initData },
        cache: 'no-store',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(apiErrorMessage(response, data, 'Не удалось загрузить оформление государственной территории.'));
      setAppearance(data);
    } catch (caught) {
      setError(safeCaughtError(caught, 'Не удалось загрузить оформление государственной территории.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!initData || !territory?.id) return;
    load();
    const refreshAwards = () => load();
    window.addEventListener('voxygen:awards-changed', refreshAwards);
    return () => window.removeEventListener('voxygen:awards-changed', refreshAwards);
  }, [initData, territory?.id]);

  async function changeBannerColor(color) {
    if (!appearance || bannerSaving) return;
    const previous = appearance;
    const gradientIds = ['aurora','prism','nebula','sunset','crystal','horizon','ribbons','velvet','orbit','flare'];
    const previousGradient = String(appearance.bannerGradient || 'aurora');
    let nextGradient = getRandomBannerGradientId();
    if (nextGradient === previousGradient) {
      const previousIndex = gradientIds.indexOf(previousGradient);
      nextGradient = gradientIds[(previousIndex + 1 + gradientIds.length) % gradientIds.length];
    }
    const next = { ...appearance, bannerColor: color, bannerGradient: nextGradient };
    setAppearance(next);
    setBannerSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`${API_BASE}/api/customization/city`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': initData },
        body: JSON.stringify({ initData, territoryId: territory.id, bannerColor: next.bannerColor, bannerGradient: next.bannerGradient }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(apiErrorMessage(response, data, 'Не удалось сохранить баннер государственной территории.'));
      await load();
      setNotice('Баннер обновлён');
      onChanged?.();
    } catch (caught) {
      setAppearance(previous);
      setError(safeCaughtError(caught, 'Не удалось сохранить баннер государственной территории.'));
    } finally {
      setBannerSaving(false);
    }
  }

  async function toggleAward(award) {
    if (!award?.id || busyAwardId) return;
    try {
      setBusyAwardId(String(award.id));
      setError('');
      setNotice('');
      const response = await fetch(`${API_BASE}/api/customization/city/award`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Init-Data': initData },
        body: JSON.stringify({ initData, territoryId: territory.id, awardId: award.id }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) throw new Error(apiErrorMessage(response, data, 'Не удалось изменить размещение награды.'));
      await load();
      setNotice(data.equipped ? 'Награда размещена на странице территории' : 'Награда снята со страницы территории');
      onChanged?.();
    } catch (caught) {
      setError(safeCaughtError(caught, 'Не удалось изменить размещение награды.'));
    } finally {
      setBusyAwardId('');
    }
  }

  const awards = Array.isArray(appearance?.territoryAwards) ? appearance.territoryAwards : [];
  const bannerColor = appearance?.bannerColor || 'none';
  const bannerGradient = appearance?.bannerGradient || 'aurora';

  return (
    <section style={{ background: 'var(--theme-color-surface)', border: '1px solid var(--theme-color-border)', borderRadius: 'var(--theme-radius-card)', padding: 'var(--theme-space-4)', marginBottom: 10 }}>
      <div className="atlas-display" style={{ fontSize: 15, fontWeight: 800, marginBottom: 10 }}>
        {MinecraftText ? <MinecraftText text={territory.name} /> : territory.name}
      </div>
      <div style={{ background: 'var(--theme-color-surface-raised)', border: '1px solid var(--theme-color-border)', borderRadius: 'var(--theme-radius-control)', padding: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 750, marginBottom: 8 }}>Оформление территории</div>
        {loading && !appearance ? <div role="status" style={{ fontSize: 12, color: 'var(--theme-color-text-muted)', padding: '8px 0' }}>Загрузка оформления…</div> : <>
          <div style={{ borderTop: '1px solid var(--theme-color-border)', paddingTop: 9 }}>
            <div style={{ fontSize: 11.5, color: 'var(--theme-color-text-muted)', marginBottom: 7 }}>Баннер</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              {VISUAL_COLORS.filter(([value]) => value !== 'none').map(([value]) => (
                <ColorDot key={value} value={value} selected={String(bannerColor) === value} disabled={bannerSaving} onClick={() => changeBannerColor(value)} title={({ red: 'Красный', orange: 'Оранжевый', yellow: 'Жёлтый', green: 'Зелёный', turquoise: 'Бирюзовый', blue: 'Синий', purple: 'Фиолетовый', magenta: 'Пурпурный', white: 'Белый' })[value] || value} />
              ))}
            </div>
            <div role="img" aria-label="Предпросмотр баннера государственной территории" style={{ marginTop: 8, height: 72, width: '100%', borderRadius: 12, border: '1px solid var(--theme-color-border)', overflow: 'hidden', background: getBannerGradient(bannerColor, bannerGradient, territory?.accent) }} />
          </div>
          <div style={{ borderTop: '1px solid var(--theme-color-border)', marginTop: 12, paddingTop: 9 }}>
            <div style={{ fontSize: 11.5, color: 'var(--theme-color-text-muted)', marginBottom: 7 }}>Награды</div>
            {awards.length === 0 ? <div style={{ fontSize: 12, color: 'var(--theme-color-text-muted)', padding: '8px 0' }}>Наград пока нет</div> : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 8 }}>
                {awards.map((award, index) => {
                  const equipped = award.slot_index !== null && award.slot_index !== undefined;
                  return (
                    <button key={award.id} type="button" disabled={Boolean(busyAwardId)} title={award.name} aria-label={`${award.name}${equipped ? ', размещена на странице' : ', не размещена'}`} aria-pressed={equipped} onClick={() => toggleAward(award)} className="press atlas-award-inventory-card" style={{ minWidth: 0, minHeight: 82, border: equipped ? '2px solid #6EE7B7' : '1px solid var(--theme-color-border)', borderRadius: 12, background: equipped ? 'rgba(110,231,183,.18)' : 'var(--theme-color-surface-raised)', color: 'var(--theme-color-text-primary)', display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gridTemplateRows: '40px minmax(0,1fr)', justifyItems: 'center', alignItems: 'center', gap: 4, padding: 6, opacity: busyAwardId && busyAwardId !== String(award.id) ? 0.6 : 1 }}>
                      <span style={{ fontSize: 32, lineHeight: 1.1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><TerritoryAwardIcon award={award} size={40} /></span>
                      <span style={{ fontSize: 11, lineHeight: 1.2, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', width: '100%', minWidth: 0 }}>{award.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>}
        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--theme-color-status-danger)', marginTop: 8 }}>{error} <button type="button" className="press" onClick={load} style={{ border: 0, background: 'transparent', color: 'var(--theme-color-action-primary)', fontWeight: 750 }}>Повторить</button></div>}
        {notice && <div role="status" style={{ fontSize: 11.5, color: 'var(--theme-color-status-success)', marginTop: 8 }}>{notice}</div>}
      </div>
    </section>
  );
}

export function MainInspectorGovernmentAppearancePanel({ initData, territories = [], onTerritoriesChanged, ui = {} }) {
  const governmentTerritories = (territories || []).filter(territory => Number(territory?.is_government || 0) === 1 && (!territory.status || territory.status === 'approved'));
  if (!governmentTerritories.length) return null;
  return (
    <div style={{ marginTop: 12, marginBottom: 12 }}>
      <div className="atlas-display" style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>
      {governmentTerritories.map(territory => (
        <GovernmentTerritoryAppearanceCard key={territory.id} territory={territory} initData={initData} onChanged={onTerritoriesChanged} ui={ui} />
      ))}
    </div>
  );
}
