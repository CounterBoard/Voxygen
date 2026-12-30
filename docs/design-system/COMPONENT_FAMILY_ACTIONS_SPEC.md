# Component Family Specification — Actions

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `src/theme/theme-tokens.css`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Layout lock:** спецификация унифицирует визуальный язык существующих действий, но не меняет их расположение, размеры, порядок, набор, доступность по ролям, сценарии, обработчики или функциональную семантику. Существующие экранные исключения сохраняются.

## 1. Цель семейства

Семейство Actions должно сделать текстовые и icon-only действия визуально узнаваемыми на всех экранах Voxygen. Единообразие достигается общей семантикой вариантов, типографикой, токенами, состояниями и качеством обратной связи — не одинаковой шириной, высотой или композицией каждой кнопки.

В семейство входят существующие shared primitives:

- `Button` — действие с текстовой подписью, при необходимости с иконкой;
- `IconButton` — действие, представленное одной иконкой и обязательным доступным именем.

Локальные controls, переключатели, wheel options и составные элементы остаются отдельными паттернами, если их контракт отличается.

## 2. Семантика вариантов

Вариант описывает смысл действия, а не экран, роль пользователя или желаемый декоративный цвет.

| Variant | Назначение | Типичные применения | Не использовать для |
|---|---|---|---|
| `primary` | Главное обычное действие текущего контекста | продолжить, открыть основной flow, подтвердить обычное действие, основное создание/сохранение | destructive actions, статусы результата |
| `neutral` | Вторичное действие или нейтральная операция | отмена, возврат, вспомогательная навигация, альтернативный выбор | ошибок и удаления |
| `success` | Действие с явно положительным/подтверждающим смыслом | одобрить, принять, подтвердить успешное решение | универсальной замены primary |
| `danger` | Разрушительное или необратимое действие | удалить, отклонить, снять, отозвать | обычной навигации, доната или вторичных действий |
| `ghost` | Низкоакцентное действие, не требующее самостоятельной залитой поверхности | компактное дополнительное действие, вторичная ссылка-кнопка | главного CTA без достаточного визуального акцента |

**Правило выбора:** сначала определить последствие действия, затем его приоритет в текущем контексте, и только после этого выбирать recipe. Не назначать success или danger только потому, что цвет хорошо смотрится в конкретной карточке.

Primary остаётся основным акцентом действия. Violet не должен конкурировать с защищённым cyan цветом самоцветов. Success/mint не используется как универсальный брендовый цвет всех кнопок.

## 3. Button — существующий контракт

### 3.1 Размеры и геометрия

| Size | Минимальная высота | Горизонтальный padding | Типографика |
|---|---:|---:|---|
| `sm` | 36 px | 12 px | label token |
| `md` | 44 px | 15 px | control token |
| `lg` | 52 px | 20 px | body token |

Общие свойства:
- radius — `--theme-button-radius` / существующий control-radius recipe;
- внутренний gap — `--theme-button-gap`;
- font — `--theme-font-body`;
- weight и line-height — существующие button tokens;
- ширина по содержимому, если явно не передан `fullWidth`;
- `minWidth: 0`, чтобы длинная подпись могла корректно сжиматься в пределах родителя.

Это зафиксированные текущие размеры shared primitive, а не предложение изменить все локальные кнопки на эти размеры.

### 3.2 Визуальный recipe

- Primary: заливка action-primary, парный contrast foreground, semantic primary border.
- Neutral: raised surface, основной текст, strong neutral border.
- Success: мягкая success surface, success foreground и border.
- Danger: мягкая danger surface, danger foreground и border.
- Ghost: прозрачная поверхность и secondary foreground без декоративной рамки.

Не добавлять поверх recipe локальные glow, дополнительную рамку или несогласованный цвет, если нет документированного экранного исключения.

### 3.3 Состояния

| Состояние | Контракт |
|---|---|
| Default | Выбранный semantic recipe и существующая геометрия |
| Hover / pointer | Только лёгкая обратная связь; не менять размеры и положение |
| Pressed | Существующая общая press interaction; без скачка layout |
| Keyboard focus | Отдельный видимый focus-visible indicator; не подменять его selected-состоянием |
| Disabled | Native disabled; текущая opacity 0.52; действие не выполняется |
| Busy / pending | Управляется вызывающим экраном; сохранять ширину, подпись/контекст и исключать повторное действие там, где это уже предусмотрено контрактом |
| Error / success result | Сообщается отдельным status/inline feedback; не превращать саму кнопку в единственный носитель результата |

У текущего `Button` нет самостоятельного публичного prop `loading`. Эта спецификация не добавляет новый prop и не меняет state model. Если экрану нужен pending state, он сохраняет свой текущий способ управления им до отдельного решения.

## 4. IconButton — существующий контракт

### 4.1 Геометрия

- Default size — `--theme-icon-button-size` (40 × 40 px).
- Radius — существующий control radius, если call site не задаёт иной.
- Glyph — `--theme-icon-button-glyph-size` и `--theme-icon-button-glyph-stroke`.
- Иконка центрируется; её SVG/glyph не задаёт hit area.
- Размер и radius, заданные конкретным экраном, сохраняются.

**Обязательное исключение:** существующие 44 × 44 px close controls и другие документированные экранные размеры не уменьшаются до 40 × 40 px ради унификации. Для компактных локальных действий также сохраняется текущая геометрия, если она является частью утверждённого layout.

### 4.2 Доступное имя

- `label` — обязательное смысловое имя действия и источник `aria-label`.
- `title` по умолчанию равен `label`.
- Внутренняя иконка скрыта от assistive technology; смысл сообщает кнопка.
- Имя описывает действие («Удалить визуал», «Закрыть окно»), а не внешний вид («Красная корзина»).

Icon-only button без доступного имени не соответствует контракту. Если подпись должна быть видна, использовать текстовый Button или существующий screen-specific control.

### 4.3 Семантические варианты

IconButton использует те же пять смысловых вариантов, но отдельные icon recipes. Не переносить background/foreground recipe текстовой кнопки механически: компактная иконка может иметь более тихую поверхность при сохранении той же семантики.

## 5. Cross-screen consistency

| Экран / область | Общее правило | Что остаётся локальным |
|---|---|---|
| Map & Territories | Общая семантика primary / neutral / success / danger | map controls, marker hit areas, map gestures and compact controls |
| Territory Page | Общие Button / IconButton recipes | существующие размеры close, edit/delete, donation and moderation controls |
| Profile | Общие recipes для обычных действий и форм | admin tools, treasury action geometry, disclosure controls |
| Visual | Primary для главного действия каталога; danger только для destructive admin actions | purchase/catalog card composition, gem balance treatment, item-specific overlays |
| Events | Общие recipes для обычных действий | date/time wheel, reminder unit switch, disclosure trigger, event-card local controls |

Эта карта задаёт общий язык, а не обязательную миграцию каждого локального элемента на shared primitive.

## 6. Правила применения

1. Один и тот же смысл действия должен использовать один variant на разных экранах, если последствия операции совпадают.
2. Если два действия внешне похожи, но одно разрушительное, их variants должны различаться.
3. В одной группе не должно быть нескольких равноправных primary actions без ясной продуктовой причины.
4. Не менять подписи, тексты подтверждения, последовательность действий и доступность по ролям в рамках визуальной миграции.
5. Не расширять/уменьшать кнопку, если это сдвигает соседние элементы или меняет перенос текста.
6. Не превращать текстовую кнопку в icon-only и наоборот без отдельного согласования.
7. Не заменять native button другим элементом ради внешнего эффекта.
8. Не использовать цвет как единственный сигнал destructive, disabled, selected или success.
9. Длинные русские подписи и локализация не должны приводить к горизонтальному overflow или скрытию важного текста.
10. Вариант не должен зависеть от того, на каком экране находится кнопка.

## 7. Что унифицируем и что не унифицируем

**Унифицируем:**
- смысл вариантов и их применение;
- типографику и внутренний gap shared Button;
- icon glyph treatment и обязательное доступное имя;
- semantic recipes через theme tokens;
- focus, disabled, pressed и pending presentation principles;
- отсутствие layout shift при изменении состояния.

**Сохраняем локальным:**
- положение, размеры и ширину, когда они заданы существующим screen contract;
- специальные wheel, segmented, disclosure, switch и map controls;
- локальные controls с иной семантикой или взаимодействием;
- роли, условия доступности и state ownership;
- уникальные композиции специализированных экранов.

## 8. Acceptance criteria для будущей реализации

- [ ] Все потребители Button / IconButton перечислены в конкретном implementation PR.
- [ ] Variant выбран по смыслу действия, а не по цвету или экрану.
- [ ] Существующие props, callbacks, type, disabled и state ownership сохранены.
- [ ] Ни один control не изменил положение, высоту, ширину или hit area без отдельного решения.
- [ ] Нет layout shift при disabled/pending/long label.
- [ ] IconButton имеет точное и понятное accessible name.
- [ ] Focus-visible визуально отличим от selected и hover.
- [ ] Проверены все опубликованные темы, контраст и reduced motion.
- [ ] Проверены длинные русские подписи и узкие viewport.
- [ ] Before/after screenshots и geometry overlay подтверждают отсутствие непредусмотренных сдвигов.
- [ ] Функциональные тесты и build проходят; ручной Telegram WebView/TalkBack QA отмечен только после фактического выполнения.

## 9. Primary color contrast decision

The current single violet token is used both as a filled action background and as text/icon foreground on dark surfaces. Those roles have opposing contrast needs: white on `#8B5CF6` is 4.23:1, while the same violet on current dark surfaces is 3.75–4.31:1.

The proposed token direction is documented in [THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md](./THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md):
- solid primary action background candidate: `#8555E8`, with white foreground at 4.71:1;
- primary accent foreground candidate: `#A78BFA`, with 5.83:1 or better on the three current base surfaces.

This is a semantic token split proposal, not an approved token or component change. Do not apply a blanket replacement: classify each use as solid background, text/icon foreground, state boundary or translucent decoration. Rendered compositing, focus visibility, theme coverage and Android/WebView checks remain mandatory. Existing component geometry, placement and behavior remain locked.

## 10. Implementation boundary

Эта спецификация не меняет `src/App.jsx`, CSS, theme tokens, API, Worker, D1, роли, permissions, экономику или production data. Она не разрешает массовую замену локальных кнопок. Будущий кодовый PR должен выбрать ограниченный набор call sites, перечислить исключения и пройти все критерии раздела 8.

**Следующее семейство для такой же спецификации:** Inputs — Field, TextAreaField, SelectField, Slider и ToggleField.
