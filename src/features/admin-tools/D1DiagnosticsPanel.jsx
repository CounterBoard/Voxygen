import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { API_BASE } from '../../config/api.js';

const formatCount = value => Number(value || 0).toLocaleString('ru-RU');
const formatSize = chars => {
  const value = Number(chars || 0);
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} млн символов`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} тыс. символов`;
  return `${formatCount(value)} символов`;
};

export function MainInspectorD1DiagnosticsPanel({ initData, ui }) {
  const { parseApiResponse, safeCaughtError } = ui;
  const [d1Diagnostics, setD1Diagnostics] = useState(null);
  const [d1DiagnosticsLoading, setD1DiagnosticsLoading] = useState(false);
  const [d1DiagnosticsError, setD1DiagnosticsError] = useState('');
  const [d1ReportCopyText, setD1ReportCopyText] = useState('');
  const [d1ReportCopyNotice, setD1ReportCopyNotice] = useState('');

  async function loadD1Diagnostics() {
    try {
      setD1DiagnosticsLoading(true);
      setD1DiagnosticsError('');
      const response = await fetch(`${API_BASE}/api/admin/diagnostics/d1`, {
        method: 'GET',
        headers: { 'X-Telegram-Init-Data': initData },
        cache: 'no-store',
      });
      const report = await parseApiResponse(response, 'Не удалось проверить базу данных.');
      if (report.readOnly !== true) throw new Error('Диагностика вернула неожиданный формат.');
      setD1Diagnostics(report);
      setD1ReportCopyText('');
      setD1ReportCopyNotice('');
    } catch (error) {
      setD1DiagnosticsError(safeCaughtError(error, 'Не удалось получить read-only отчёт D1.'));
    } finally {
      setD1DiagnosticsLoading(false);
    }
  }

  async function copyD1Diagnostics() {
    if (!d1Diagnostics) return;
    const text = JSON.stringify(d1Diagnostics, null, 2);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setD1ReportCopyText('');
      setD1ReportCopyNotice('JSON-отчёт скопирован. Его можно отправить для анализа.');
    } catch {
      setD1ReportCopyNotice('Автокопирование недоступно. Выделите текст ниже и скопируйте его вручную.');
      setD1ReportCopyText(text);
    }
  }

  const summary = d1Diagnostics?.summary || {};
  const findings = summary.findings || [];
  const statusColor = summary.status === 'critical' ? 'var(--theme-color-status-danger)'
    : summary.status === 'attention' ? 'var(--theme-color-status-warning, var(--theme-color-status-danger))'
      : 'var(--theme-color-status-success)';
  const totalRows = summary.rowCount ?? (d1Diagnostics?.tables || []).reduce((sum, item) => sum + Number(item.rows || 0), 0);
  const totalLargeChars = (d1Diagnostics?.largeDataFields || []).reduce((sum, item) => sum + Number(item.totalCharacters || 0), 0);

  return (
    <div style={{ background: 'var(--theme-color-surface)', border: '1px solid var(--theme-color-border)', borderRadius: 'var(--theme-radius-card)', padding: 'var(--theme-space-4)', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <ShieldCheck size={16} color="var(--theme-color-status-success)" />
        <div className="atlas-display" style={{ fontSize: 16, fontWeight: 700 }}>Диагностика D1</div>
        <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--theme-color-status-success)', fontWeight: 700 }}>ТОЛЬКО ЧТЕНИЕ</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--theme-color-text-muted)', lineHeight: 1.45, marginBottom: 10 }}>
        Инвентаризация таблиц и индексов, объём крупных полей, режим хранения скриншотов, связи и потенциальные проблемы. Значения настроек и содержимое изображений не раскрываются.
      </div>
      <button onClick={loadD1Diagnostics} disabled={d1DiagnosticsLoading} className="press" style={{ width: '100%', border: 'none', borderRadius: 10, padding: '10px 12px', background: 'var(--theme-color-status-success)', color: 'var(--theme-color-status-success-contrast)', fontWeight: 700 }}>
        {d1DiagnosticsLoading ? 'Проверка базы…' : 'Получить read-only отчёт'}
      </button>
      {d1DiagnosticsError && <div role="alert" style={{ fontSize: 12, color: 'var(--theme-color-status-danger)', marginTop: 8 }}>{d1DiagnosticsError}</div>}
      {d1Diagnostics && (
        <div style={{ marginTop: 12, fontSize: 12, lineHeight: 1.5 }}>
          <div style={{ color: 'var(--theme-color-text-muted)', marginBottom: 8 }}>Снимок: {new Date(d1Diagnostics.generatedAt).toLocaleString()} · таблиц: {formatCount(summary.tableCount ?? d1Diagnostics.tables?.length)}</div>
          <div style={{ border: '1px solid var(--theme-color-border)', borderRadius: 10, padding: 10, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 800, color: statusColor }}>
                {summary.status === 'critical' ? 'Требуется внимание: критическая проблема' : summary.status === 'attention' ? 'Есть замечания' : summary.status === 'review' ? 'Нужна проверка отдельных связей' : 'Критичных проблем не найдено'}
              </span>
            </div>
            <div style={{ color: 'var(--theme-color-text-muted)', marginTop: 3 }}>Итог формируется по проверкам этого отчёта, а не по физическому размеру базы или производительности запросов.</div>
            {findings.length > 0 ? findings.map((item, index) => (
              <div key={item.code || index} style={{ borderTop: '1px solid var(--theme-color-border)', paddingTop: 8, marginTop: 8 }}>
                <div style={{ fontWeight: 700 }}>{item.title}</div>
                <div>{item.detail}</div>
                <div style={{ color: 'var(--theme-color-text-muted)' }}>Рекомендация: {item.recommendation}</div>
              </div>
            )) : <div style={{ marginTop: 6 }}>Проверки завершились без замечаний.</div>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginBottom: 10 }}>
            {[
              ['Всего записей', formatCount(totalRows)],
              ['Таблиц / индексов', `${formatCount(summary.tableCount ?? d1Diagnostics.tables?.length)} / ${formatCount(summary.indexCount)}`],
              ['Крупные поля', formatSize(totalLargeChars)],
              ['Ошибки FK', formatCount(summary.foreignKeyViolations ?? d1Diagnostics.foreignKeyViolations?.count)],
            ].map(([label, value]) => (
              <div key={label} style={{ background: 'var(--theme-color-surface-raised)', borderRadius: 10, padding: 10 }}>
                <div style={{ color: 'var(--theme-color-text-muted)', fontSize: 10 }}>{label}</div>
                <div style={{ fontSize: 17, fontWeight: 800 }}>{value}</div>
              </div>
            ))}
          </div>
          <details style={{ borderTop: '1px solid var(--theme-color-border)', paddingTop: 8 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Крупные данные и настройки</summary>
            {(d1Diagnostics.largeDataFields || []).map(item => (
              <div key={`${item.table}.${item.column}`} style={{ padding: '6px 0', borderBottom: '1px solid var(--theme-color-border)' }}>
                <div style={{ fontWeight: 700 }}>{item.table}.{item.column}</div>
                <div>{formatSize(item.totalCharacters)} суммарно · максимум {formatSize(item.largestValueCharacters)}</div>
              </div>
            ))}
            {(d1Diagnostics.appSettings || []).length > 0 && <div style={{ marginTop: 8, fontWeight: 700 }}>Ключи app_settings (значения скрыты)</div>}
            {(d1Diagnostics.appSettings || []).map(item => (
              <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0' }}>
                <span style={{ overflowWrap: 'anywhere' }}>{item.key} <span style={{ color: 'var(--theme-color-text-muted)' }}>· {item.valueKind}</span></span>
                <span style={{ whiteSpace: 'nowrap' }}>{formatSize(item.valueCharacters)}</span>
              </div>
            ))}
          </details>
          <details style={{ borderTop: '1px solid var(--theme-color-border)', paddingTop: 8, marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Хранение скриншотов</summary>
            {(d1Diagnostics.screenshotStorage || []).length ? d1Diagnostics.screenshotStorage.map(item => (
              <div key={item.storageMode} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '4px 0' }}>
                <span>{item.storageMode}</span><span>{formatCount(item.rows)} · {formatSize(item.imageCharacters)}</span>
              </div>
            )) : <div style={{ color: 'var(--theme-color-text-muted)' }}>Нет данных о режимах хранения или таблица ещё не содержит нужных колонок.</div>}
          </details>
          <details style={{ borderTop: '1px solid var(--theme-color-border)', paddingTop: 8, marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Таблицы, статусы и связи</summary>
            {(d1Diagnostics.tables || []).map(item => (
              <div key={item.table} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '3px 0' }}>
                <span>{item.table}</span><span>{formatCount(item.rows)}</span>
              </div>
            ))}
            {Object.keys(d1Diagnostics.statusCounts || {}).length > 0 && <div style={{ marginTop: 8, fontWeight: 700 }}>Распределение статусов</div>}
            {Object.entries(d1Diagnostics.statusCounts || {}).map(([table, statuses]) => (
              <div key={table} style={{ padding: '4px 0' }}>
                <div style={{ fontWeight: 600 }}>{table}</div>
                <div>{Object.entries(statuses).map(([status, count]) => `${status}: ${formatCount(count)}`).join(' · ')}</div>
              </div>
            ))}
            {d1Diagnostics.legacyDeletedTerritoryArchive?.available && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontWeight: 700 }}>Устаревший архив удалённых территорий</div>
                <div>{formatCount(d1Diagnostics.legacyDeletedTerritoryArchive.rows)} строк — проверить и удалить после резервного копирования.</div>
              </div>
            )}
            <div style={{ marginTop: 8, fontWeight: 700 }}>Ссылки на отсутствующие территории</div>
            {(d1Diagnostics.orphanTerritories || []).length ? d1Diagnostics.orphanTerritories.map(item => (
              <div key={item.table} style={{ padding: '4px 0' }}>{item.table}: {formatCount(item.rows)} · ID: {(item.sampleIds || []).join(', ') || 'не получены'}</div>
            )) : <div>Не обнаружены.</div>}
            <div style={{ marginTop: 8, fontWeight: 700 }}>Другие осиротевшие связи</div>
            {(d1Diagnostics.orphanRelations || []).length ? d1Diagnostics.orphanRelations.map(item => (
              <div key={item.table} style={{ padding: '4px 0' }}>{item.table}: {formatCount(item.rows)}</div>
            )) : <div>Не обнаружены.</div>}
            <div style={{ marginTop: 8, fontWeight: 700 }}>Индексы</div>
            <div>{formatCount(summary.indexCount)} индексов; подробный список — в JSON-отчёте.</div>
          </details>
          <details style={{ borderTop: '1px solid var(--theme-color-border)', paddingTop: 8, marginTop: 8 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Подробности отчёта (JSON)</summary>
            <pre style={{ maxHeight: 340, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 10.5, lineHeight: 1.4, background: 'var(--theme-color-surface-raised)', borderRadius: 9, padding: 8 }}>{JSON.stringify(d1Diagnostics, null, 2)}</pre>
          </details>
          <button onClick={copyD1Diagnostics} className="press" style={{ width: '100%', border: '1px solid var(--theme-color-border)', borderRadius: 10, padding: '8px 12px', marginTop: 10, background: 'var(--theme-color-surface-raised)', color: 'var(--theme-color-text-primary)', fontWeight: 700 }}>Скопировать JSON отчёта</button>
          {d1ReportCopyNotice && <div role="status" style={{ fontSize: 11, color: 'var(--theme-color-text-muted)', marginTop: 6 }}>{d1ReportCopyNotice}</div>}
          {d1ReportCopyText && <textarea readOnly value={d1ReportCopyText} onFocus={event => event.currentTarget.select()} rows={7} aria-label="JSON отчёта D1" style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, background: 'var(--theme-color-surface-raised)', border: '1px solid var(--theme-color-border)', borderRadius: 9, padding: 8, color: 'var(--theme-color-text-primary)', fontSize: 10, lineHeight: 1.4 }} />}
          <div style={{ color: 'var(--theme-color-text-muted)', marginTop: 8 }}>Физический размер базы и фактическую нагрузку нужно смотреть в Cloudflare Dashboard. Отчёт не является резервной копией. Никакие записи не изменяются и не удаляются.</div>
        </div>
      )}
    </div>
  );
}
