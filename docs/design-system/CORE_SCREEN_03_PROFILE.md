# Core Screen 03 — Profile: source and screenshot audit

**Версия:** 0.1 — audit draft.  
**Дата:** 30 декабря 2026 года.  
**Статус:** аудит текущего экрана; визуальное предложение ещё не утверждено.  
**Последовательность:** следующий экран после Core Screen 02 — Territory Page.  
**Расширенный аудит административных панелей:** [CORE_SCREEN_03_PROFILE_ADMIN_AUDIT.md](./CORE_SCREEN_03_PROFILE_ADMIN_AUDIT.md).  
**Визуальная спецификация:** [CORE_SCREEN_03_VISUAL_SPEC.md](./CORE_SCREEN_03_VISUAL_SPEC.md).  
**Источники:** `src/App.jsx`, `src/features/profile/useTelegramProfile.js`, `src/features/settings/useUserSettings.js`, `src/features/territory-management/CityManagementProfile.jsx`, `src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx`, screenshots archive #13, #20, #21, общий [Screenshot Evidence Audit](./SCREENSHOT_EVIDENCE_AUDIT_2026-12-29.md).

> **Предварительное ограничение компоновки:** до отдельного согласования сохранять текущий порядок, расположение и состав элементов профиля. Наличие двух уже существующих режимов отображения (обычный и accordion) — часть текущего функционального контракта, а не повод создавать третий режим или менять настройки.

---

## 1. Границы аудита

Экран Profile — не одна карточка, а контейнер персональной идентичности и нескольких функциональных зон: профиль Telegram/Minecraft, покупки/визуал, управление территориями, казна, инструменты главного инспектора и настройки. На скриншоте #13 видна длинная страница с несколькими секциями управления; #20 показывает отдельное окно настроек; #21 — увеличенный фрагмент управления.

Скриншоты подтверждают только видимые состояния. Реальные условия отображения и поведение сверялись с JSX/hook-кодом. Runtime Telegram WebView, все роли и реальные данные вручную не проверялись.

## 2. Экранный контейнер и порядок блоков

Подтверждённая реализация `ProfileScreen` в `src/App.jsx`:

1. Заголовок «Профиль».
2. Ошибка загрузки профиля (если есть) с сохранением последнего подтверждённого состояния и действием «Повторить».
3. Profile identity card:
   - Minecraft avatar/skin;
   - Minecraft nickname или placeholder;
   - статус/роль;
   - кнопка личных настроек;
   - дополнительная кнопка глобальных настроек для main inspector;
   - Telegram username/id;
   - форма отправки ника на подтверждение для пользователей, которым это требуется.
4. Дальнейшее содержимое зависит от `profileAccordionMode`:
   - **обычный режим:** инвентарь покупок (или менеджер наград для main inspector), панель оформления государственных территорий для main inspector, treasury cards, затем management panels для manager territories и read-only panels для resident territories;
   - **accordion mode:** покупки / менеджер наград в disclosure, панель государственного оформления, затем для каждой территории disclosure с CityManagementProfile и отдельный disclosure казны (кроме inspector).
5. MainInspectorPanel для main inspector.
6. ProfileSettingsModal, открываемый кнопкой настроек.

Порядок и условия должны оставаться привязанными к текущей реализации. Нельзя считать, что все пользователи видят все секции.

## 3. Profile identity card

**Подтверждено кодом**
- Контейнер: Surface, border, radius card, padding 10 px, нижний интервал 8 px.
- AvatarHead: 46 px.
- Nickname: 15 px, weight 600, MinecraftText.
- Role/status line: 11.5 px; inspector/main inspector, verified, pending, none — разные состояния.
- Personal settings button: 44 × 44 px.
- Main inspector global settings button: отдельная mint-семантика, 44 × 44 px.
- Telegram identity line: 11.5 px muted.
- Nickname claim field + full-width action appear only when profile requires nickname and user is not inspector.
- Profile error banner has retry.

**Скриншоты**
- #13 подтверждает avatar/nickname/status card в начале длинной страницы.
- #20 показывает, что персональные настройки открываются отдельным modal.
- #21 является увеличенным фрагментом management area, не новым экраном.

**Визуальные риски / QA**
- Длинный Minecraft nickname и длинный Telegram username не должны сталкиваться с двумя settings controls.
- Ролевые статусы должны различаться не только цветом.
- Состояния pending/rejected/none/verified/loading/error должны иметь ясные тексты; не подменять отсутствие профиля сетевой ошибкой.
- Telegram ID/username — техническая метаинформация; не делать визуальным заголовком.

## 4. Покупки / inventory

**Подтверждено кодом**
- В обычном режиме ProfileInventory является самостоятельной surface panel.
- В accordion mode он вложен в ProfileDisclosure «Покупки».
- Loading, error, empty state.
- Содержимое группируется: сначала markers (category «метка»), затем остальные items.
- InventoryGrid: 4 columns, square cells, imageFit contain.
- Embedded variant убирает собственную внешнюю поверхность/заголовок.

**Визуальная задача**
- Сохранить сетку 4 колонки и текущий порядок категорий.
- Изображение предмета — главный объект; не добавлять декоративные подписи или новые карточки без доказанной необходимости.
- Empty state должен быть спокойным и не конкурировать с заголовком.
- Loading/error не должны схлопывать или резко перестраивать соседние секции.

## 5. Treasury cards

**Подтверждено кодом**
- Показываются пользователям, не являющимся inspectors, для доступных территорий.
- Обычный режим: отдельная карточка на территорию.
- Accordion mode: отдельный disclosure «Казна: [название территории]».
- Внутри — две соседние balance surfaces: «В казне» и «Ваш баланс».
- Значения и gem icon используют защищённый `--content-color-gem` (#38BDF8), не community rating.
- Поле количества и кнопка «Пополнить» в одной строке; кнопка имеет фиксированную ширину 120 px.
- Loading/error/notice и busy state; deposit использует финансовый operation token/idempotency logic.

**Визуальные риски**
- Не путать gem currency cyan с двумя рейтингами территории.
- Числа балансов должны оставаться читаемыми и не переноситься друг на друга.
- Ошибка и подтверждение операции должны быть явно различимы.
- Busy state не должен менять ширину кнопки и поля.

**Ограничение:** не менять финансовую логику, суммы, payload, idempotency, balance calculations или доступ к казне в рамках визуальной работы.

## 6. CityManagementProfile

Это крупная вложенная функциональная область. Её нельзя редизайнить как единый безликий accordion: в ней несколько разных задач.

### 6.1 Manager mode (editable)

Подтверждено кодом:
- Название территории: поле + edit action.
- Дополнительная информация: TextAreaField (до 542 символов) + save action; read mode показывает formatted text.
- Основатели/мэры: roster, avatar, nickname, username; действия понижения и назначения контакта для объявления в допустимых условиях.
- Жители: add/invite field and action; roster; promote/demote/remove; pending invites and cancel.
- Оформление территории: banner color picker, preview 72 px, marker inventory, award inventory / equip state.
- Набор: recruitment description, publish/hide controls, saving/error/notice.
- Request inspector rating action.
- Общие error/toast states.

### 6.2 Resident mode (read-only)

- Использует тот же CityManagementProfile с `readOnly`.
- Поля отображаются без редактирования.
- Состав жителей и оформление доступны для просмотра, но действия управления скрыты.
- Внизу присутствует «Покинуть территорию» с confirm и busy state.
- Не превращать read-only view в другой информационный продукт: он должен оставаться тем же экраном с отключёнными действиями по текущему контракту.

### 6.3 Embedded accordion mode

- Вложенная панель использует прозрачную внешнюю поверхность, без дополнительной дублирующей карточки.
- Внутренние секции CityProfileSection используют ProfileDisclosure secondary.
- Секции: «Основатели/мэры», «Жители», «Оформление территории», «Набор».
- Существующая последовательность и условное наличие «Основатели/мэры» сохраняются.

### 6.4 Визуальные риски

- Слишком много одинаковых поверхностей может скрыть иерархию: профиль → территория → задача → действие.
- Roster actions имеют небольшие видимые controls; проверить реальные hit targets и доступные имена.
- Banner color dots и marker/award inventory — визуальные инструменты, не обычные настройки.
- Award equipped state использует mint/green border and soft fill; не спутать его с ошибкой или общим selected state.
- Recruitment description — пользовательский текст; сохранить формат и длину.
- Read-only mode должен быть визуально понятным, не имитировать editable inputs.

## 7. ProfileDisclosure / accordion mode

**Подтверждено кодом**
- Disclosure имеет `aria-expanded` и `aria-controls`.
- Primary variant: Surface, card radius, header min-height 58 px, horizontal padding 15 px, 18 px display title.
- Secondary variant: Surface-raised, control radius, header min-height 44 px, padding 10 × 12 px, 13 px bold title.
- Chevron rotates on expand; uses motion tap token.
- Content is hidden with native `hidden` when collapsed.
- Settings `profileAccordionMode` determines whether profile sections are wrapped in disclosures.

**Принцип**
- Accordion mode is an existing user preference. Не удалять, не переименовывать и не менять поведение в рамках визуального обновления.
- Не добавлять дополнительные уровни раскрытия сверх существующих.
- Визуально primary/secondary disclosures должны различаться по иерархии, но сохранять общую компонентную семью.

## 8. Profile Settings modal

**Подтверждено кодом и screenshot #20**
- Окно modal с safe-area padding, max-width token, modal radius, scrim, vertical scroll.
- Header «Настройки» и action button Save/close.
- Основные настройки:
  - выбор темы с prev/next arrows, name, description, indicator dots;
  - timezone;
  - map zoom slider and current percent;
  - toggle «Режим аккордеонов».
- Уведомления:
  - event notifications;
  - per-territory notification toggles with role description.
- Restore defaults button.
- Auto-save queue/debounce, loading/error/retry, pending changes flush on close.
- Global overrides can expire; settings may show global values and personal fallbacks.

**Визуальные риски**
- Auto-save must be visually distinguishable from explicit Save/close action; do not imply that closing cancels pending changes.
- Theme preview selector should retain its swipe and keyboard behavior.
- Long territory names and list of toggles must scroll inside modal.
- Keyboard and safe-area must not obscure final controls.
- Toggle role semantics use switch and aria-checked.

## 9. Main inspector-only areas

- MainInspectorAwardManager is shown instead of standard purchases inventory.
- MainInspectorGovernmentAppearancePanel appears only for main inspector and only when approved government territories exist.
- MainInspectorPanel appears at the end for main inspector.
- Global settings button appears in identity card only for main inspector.
- Do not infer the contents or redesign these panels from screenshots #13/#21 alone; require separate focused source audit and screenshots before detailed visual specification.

## 10. State matrix

| Area | States to cover |
|---|---|
| Profile card | loading, verified, pending, none, rejected, error with stale data |
| Nickname claim | empty, typing, submitting, accepted/pending, validation error |
| Inventory | loading, empty, loaded, error |
| Treasury | loading, balance loaded, deposit idle, busy, success, insufficient funds, API error |
| Management | editable manager, read-only resident, empty roster, pending invite, invite error |
| Banner/marker/awards | loading, selected, equipped, saving, conflict/limit, error |
| Recruitment | disabled/hidden, enabled/published, saving, error, read-only |
| Disclosure | collapsed, expanded, keyboard focus |
| Settings modal | loading, loaded, autosaving, error, retry, long content, closing |
| Notifications | enabled, disabled, per-territory role variations |
| Main inspector | award manager, government appearance, admin panel |

## 11. Accessibility and responsive QA backlog

- [ ] 320 / 360 / 390 CSS px; landscape and short viewport.
- [ ] Long nickname, username, territory names and multiple managed/resident territories.
- [ ] Profile card actions at 320 px with one/two settings buttons.
- [ ] 4-column inventory on smallest viewport.
- [ ] Treasury balances and deposit row on smallest viewport.
- [ ] Roster controls: hit targets, accessible names, keyboard focus.
- [ ] ProfileDisclosure keyboard operation and expanded/collapsed announcement.
- [ ] Modal scroll, safe area, Android Back, focus entry/return, TalkBack.
- [ ] Settings theme selector: swipe, arrows, keyboard.
- [ ] Reduced motion.
- [ ] Read-only vs manager action visibility.
- [ ] Color contrast on selected awards, status chips, disabled controls and user-generated banner previews.
- [ ] Verify ordinary and accordion modes independently; compare section order and functional content.

## 12. Связанный аудит административных панелей

Детальная source-проверка инструментов главного инспектора, каталога/выдачи наград, государственного оформления, управления инспекторами и пользователями, FAQ, D1 diagnostics, выданных наград и GlobalSettingsPanel вынесена в [CORE_SCREEN_03_PROFILE_ADMIN_AUDIT.md](./CORE_SCREEN_03_PROFILE_ADMIN_AUDIT.md). Она дополняет этот документ и не меняет порядок или состав профиля.

## 13. Implementation gate

This audit is not approval to implement. Before visual proposal:
1. Confirm which Profile screenshots are current for the present build.
2. Complete source audit of main-inspector panels and all nested management states.
3. Produce visual hierarchy and component recipes without moving existing elements.
4. Preserve both profile modes and existing user preference.
5. Approve visual spec separately before any code changes.

**No code, CSS, API, database, role, financial or production-data changes were made.**
