# Core Screen 02 — Component Recipes & State Board

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** детальная визуальная проработка; предложения к утверждению перед кодовой реализацией.  
**Родительский документ:** [CORE_SCREEN_02_VISUAL_SPEC.md](./CORE_SCREEN_02_VISUAL_SPEC.md).  
**Аудит поведения:** [CORE_SCREEN_02_TERRITORY_PAGE.md](./CORE_SCREEN_02_TERRITORY_PAGE.md).  
**Layout lock:** [CORE_SCREEN_02_LAYOUT_PROPOSAL.md](./CORE_SCREEN_02_LAYOUT_PROPOSAL.md).

> **Абсолютный layout lock:** существующие элементы остаются на своих местах. Не менять порядок, DOM-композицию, ширину/высоту блоков, размеры контролов, отступы, позиционирование, порядок действий и поведение. Этот документ предлагает визуальные рецепты и правила состояний. Если визуальная правка требует изменения геометрии, она не входит в этот этап и требует отдельного согласования.

## 1. Как читать этот документ

Для каждого элемента разделены три уровня:

- **Текущая реализация** — подтверждённое свойство исходного JSX/CSS.
- **Визуальное направление** — предлагаемый внешний вид при сохранении геометрии.
- **Что запрещено менять** — контракт, который нельзя случайно затронуть.

Источник текущих значений — `main`, снимки исходников от 30.12.2026. Сравнение не означает, что все текущие стили плохие: уже удачные паттерны следует сохранить.

## 2. Component recipe board

### 2.1 Banner / territory identity

**Текущая реализация**
- Высота контейнера — 150 px.
- Индивидуальный фон строится через `getBannerGradient` на основе данных территории.
- Back control: 44 × 44 px, круглый, верхний левый угол, тёмная полупрозрачная подложка и blur.
- Award control: 52 × 52 px, верхний правый угол; несколько наград размещаются рядом.
- Название — Manrope/display, 24 px, weight 700, line-height 1.16.
- Координаты — 13 px, secondary text.
- Для названия используется `--theme-shadow-cover-title`.

**Визуальное направление**
- Сохранить banner как единственную крупную индивидуальную цветовую плоскость экрана.
- Не накладывать поверх него общий фиолетовый wash: исходный цвет территории — часть пользовательского контента.
- Back и award controls должны читаться как одна семья overlay icon controls: одинаковая логика контраста и состояния фокуса, но текущие разные размеры и позиции не унифицировать.
- На ярком баннере приоритет — читаемость названия и иконок; на тёмном — видимая граница контролов.
- Не усиливать title shadow автоматически: проверить три класса фона — светлый, тёмный и высококонтрастный/пёстрый.

**Не менять:** 150 px, название/координаты, позицию back, расположение и размеры award controls, индивидуальный фон территории.

### 2.2 Metrics row / ScoreBadge

**Текущая реализация**
- Два компонента `ScoreBadge` с `size="lg"`: `curator` и `community`.
- Базовый токен large badge: высота 48 px, размер значения 20 px, padding 11 × 17 px.
- Curator использует mint/green, community — purple.
- Порядок: curator, community.
- Донат — соседнее действие, высота 48 px, min-width 72 px, padding 0 12 px, radius 14 px.

**Визуальное направление**
- Сохранить оба badge как игровые метрики, не превращать их в большие KPI-карточки.
- Сохранить цветовую семантику: mint = curator/inspector; purple = community/player.
- Сохранять достаточную разницу между значениями и декоративной иконкой; число — главный элемент badge.
- Не добавлять подписи внутрь строки и не переставлять показатели.
- Состояния загрузки/недоступности не должны менять ширину строки или сдвигать кнопку доната.

**Не менять:** размеры ScoreBadge, порядок, значения, типы рейтингов, алгоритм, доступность по ролям.

### 2.3 Donation action

**Текущая реализация**
- Кнопка содержит Heart icon и текст «Донат».
- 48 px высотой, min-width 72 px, radius 14 px.
- Сейчас использует `status-danger` для border, soft background и foreground.
- Для government territory скрыта.

**Визуальное направление — предлагается**
- Перевести визуальную семантику с Danger на Primary: `--theme-recipe-button-primary` либо согласованный primary-soft recipe, если кнопка должна быть менее доминирующей.
- Сохранить Heart, текст, размер, форму, положение и открытие того же DonationModal.
- Не использовать красный danger только из-за символа сердца: красный должен оставаться доступен для destructive/error.
- Визуальный приоритет: заметное, но не конкурирующее с рейтингами действие.
- Проверить контраст текста на primary fill. Текущий white / `#8B5CF6` даёт 4.23:1; для обычного текста это ниже 4.5:1. Перед выбором solid primary проверить `--theme-color-action-primary-contrast` и фактическую кнопку. Альтернатива — primary-soft с фиолетовым текстом и достаточным контрастом.

**Не менять:** условие government, открытие modal, финансовый сценарий, подпись, иконку, размеры, расположение.

### 2.4 Additional information

**Текущая реализация**
- Рендерится только при непустом `additional_info`.
- Surface background, border, radius 14 px, padding 12 px.
- Текст TelegramMinecraftText, 13.5 px, line-height 1.55.

**Визуальное направление**
- Оставить спокойной информационной поверхностью; без яркой цветной рамки и без glow.
- Сохранить Minecraft formatting, ссылки и пользовательские цвета.
- Текст — primary; ссылки должны отличаться не только цветом, иметь видимый focus.
- Длинный текст остаётся целиком доступным, без скрытого clamp.

**Не менять:** условие отображения, положение, отступы, форматирование и интерактивность ссылок.

### 2.5 Screenshot gallery

**Текущая реализация**
- SectionTitle с Camera, «Скрины» и количеством.
- Горизонтальная лента, gap 8 px, scroll, нижний padding 4 px.
- ShotThumb открывает Lightbox.
- Delete control расположен поверх миниатюры, сейчас 24 × 24 px.
- Add tile показывается при verified nickname.
- Только approved screenshots входят в массив галереи.

**Визуальное направление**
- Фотография остаётся главным содержимым миниатюры: без декоративных карточных рамок, дополнительных подписей и тяжёлых теней.
- Единый treatment для границы/радиуса/кадрирования миниатюр, согласованный с уже используемым ShotThumb.
- Delete control: визуально компактный круглый destructive overlay; его видимая графика не должна теряться на светлых снимках. Скрытая/внешняя hit-area должна достигать общего 44 × 44 px контракта без изменения визуальной позиции и размеров миниатюры. Реализуемость такого hit-area проверить в DOM отдельно.
- Add tile должен выглядеть как действие добавления медиа, а не как ещё одна фотография.
- Focus ring не должен обрезаться контейнером или сливаться с изображением.
- Upload pending/approval не изображать как approved thumbnail: текущий контракт публикации остаётся прежним.

**Не менять:** горизонтальную ориентацию, порядок, размеры миниатюр, открытие Lightbox, права удаления/загрузки, approved filter.

### 2.6 Residents trigger and modal

**Текущая реализация**
- Trigger row: full width, Surface background, border, radius 14 px, padding 11 × 13 px.
- Users icon 15 px, подпись «Жители», справа resident count и arrow.
- Скрыт на government territory.
- Modal: managers first with success-soft surface and mint role label, then residents on raised surface; AvatarHead size 40 px.

**Визуальное направление**
- Сохранить строку как навигационный trigger, а не превращать в dashboard card.
- Счётчик — спокойная метаинформация; стрелка показывает переход.
- В modal основатель/мэр и житель различаются семантикой роли, но не чрезмерно разными стилями карточек.
- Success/mint применяется только к статусу основателя/мэра, не ко всей строке и не к каждому аватару.
- Для длинных ников не допускать горизонтального переполнения; не расширять modal за viewport.

**Не менять:** место trigger, условие government, порядок групп, fallback legacy residents, содержание списка.

### 2.7 Own rating form

**Текущая реализация**
- Surface panel, border, radius 16 px, padding 12 px.
- Заголовок «Ваша оценка» 14 px.
- Четыре критерия: Целостность, Комфортность, Атмосферность, Детализированность.
- Label 12 px, muted; slider uses existing theme geometry (track 4 px, thumb 18 px); numerical value 17 px.
- Player uses primary purple; inspector uses success mint.
- Save button full width; color follows player/inspector variant.
- Cooldown shows Check icon and success text.

**Визуальное направление**
- Сохранить единый ритм четырёх строк; не делать из каждого критерия отдельную карточку.
- Название критерия должно быть читаемым до взаимодействия; выбранное число остаётся видимым и не зависит только от цвета.
- Thumb имеет отчётливую границу/контраст относительно трека; focus state виден.
- Player/inspector различаются акцентом и подписью/доступной семантикой, не меняя расположение или набор полей.
- Cooldown — подтверждённое состояние с текстовым объяснением; не показывать форму активной отправки.
- Save button сохраняет фиксированную ширину и геометрию в idle/loading/disabled.

**Не менять:** критерии, порядок, диапазон 1–5, cooldown, роль-проверки, отправку и обновление агрегатов.

### 2.8 Review composer

**Текущая реализация**
- Перед списком отзывов, если пользователь не owner и имеет verified nickname.
- Field и Send action в одной строке; send button 44 × 44 px.
- Для inspector используется success/mint вариант; для player — primary/purple.
- Без nickname отображается подсказка и переход в профиль.
- Owner не видит composer.

**Визуальное направление**
- Composer воспринимается как одно поле ввода и одна связанная кнопка отправки.
- Placeholder остаётся подсказкой, не единственным accessible name.
- Focus у поля и кнопки различим; при ошибке не полагаться только на цвет.
- Disabled/loading сохраняют размеры кнопки и поля.
- Inspector variant остаётся mint, player — purple.

**Не менять:** позицию composer, permission conditions, placeholder copy без отдельного решения, действие Send, поведение refresh.

### 2.9 Review card and author metadata

**Текущая реализация**
- Surface card, border, radius control (12 px), padding 12 px.
- Avatar 28 px; author nickname 13 px.
- Inspector/resident labels используют разные семантические акценты.
- Edit/delete controls 28 × 28 px, при наличии разрешения.
- Отзыв выводится через TelegramMinecraftText.

**Визуальное направление**
- Текст отзыва визуально важнее метаданных.
- Автор, аватар и роль образуют компактную identity line.
- Inspector label: success-soft background + success text/border; resident label: primary-soft background + primary text/border. Не использовать яркую сплошную рамку, если она не нужна для контраста.
- Edit/delete controls остаются компактными визуально; внешняя hit-area должна соответствовать общему touch-target контракту, если это возможно без сдвига соседних элементов.
- Delete всегда destructive, edit — primary-soft.
- Не менять правила, кто видит эти действия.

**Не менять:** порядок author line/content, размеры карточки/аватара, условия edit/delete, Minecraft formatting.

### 2.10 Owner reply / reply editor

**Текущая реализация**
- Reply nested inside review, surface-raised background, left mint border 2 px, radius 10 px, padding 8 × 10 px.
- Author reply name uses success color.
- Owner sees edit/delete controls.
- Edit state shows Field and Save action.

**Визуальное направление**
- Вложенность должна читаться с первого взгляда, но reply не должен выглядеть отдельной независимой review card.
- Сохранить mint left marker как обозначение официального ответа основателя/мэра.
- В read mode текст ответа остаётся спокойным и хорошо читаемым.
- В edit mode поле визуально явно редактируемое, Save — primary; Delete — danger.
- Сохранить различие между опубликованным ответом и composer.

**Не менять:** вложенность, автора, условия показа и редактирования, подтверждение удаления, API.

## 3. Shared state board

| Компонент | Состояние | Визуальное правило | Проверка |
|---|---|---|---|
| Banner | bright/dark/custom | Название и controls читаемы на любом фоне | 3 класса баннеров |
| Back/Award | idle/focus/pressed | Overlay контраст, заметный focus | клавиатура + TalkBack |
| ScoreBadge | normal/loading/empty value | Нет сдвига строки; смысл различим не только цветом | оба рейтинга |
| Donation | idle/pressed/focus/disabled | Primary semantics; стабильный размер | контраст, government hidden |
| Additional info | short/long/links | Перенос без overflow, ссылки видимы | длинный Minecraft text |
| Gallery | empty/populated/upload error | Add affordance; image-first; delete distinct | пустая/полная/ошибка |
| Residents | modal open/long list/empty | Две группы; читаемые роли; scroll | много жителей |
| Rating | editable/cooldown/loading/error | Число видно; player/inspector variants | обе роли и cooldown |
| Composer | idle/focus/disabled/loading/error | Сохранение ширины и доступного имени | nickname/role cases |
| Review | read/edit/delete | Контент важнее метаданных | длинный отзыв |
| Reply | absent/read/edit/delete | Вложенный официальный ответ | все reply states |
| Modal | open/scroll/close | Стабильный фокус и viewport | Android Back/TalkBack |
| Lightbox | open/change/close | Изображение — главный объект | несколько approved shots |

## 4. Visual acceptance checklist

- [ ] Сравнить обычную территорию до/после на одном viewport.
- [ ] Сравнить government territory до/после.
- [ ] Пиксельное сравнение геометрии: banner 150 px, metrics row, donation, gallery, resident trigger, rating panel, review cards.
- [ ] Убедиться, что ни один блок не переместился и не изменил порядок.
- [ ] Убедиться, что размеры ScoreBadge, controls, thumbnails и modal не изменились без отдельного решения.
- [ ] Проверить donation primary variant и контраст реального текста.
- [ ] Проверить все состояния с реальными данными, а не только пустые mockups.
- [ ] Проверить 320/360/390 CSS px и landscape.
- [ ] Проверить TalkBack, keyboard focus, touch targets, modal focus return.
- [ ] Проверить reduced motion и все опубликованные темы.
- [ ] Зафиксировать любые геометрические дефекты отдельно; не исправлять их в рамках косметического PR без разрешения.

## 5. Открытые решения перед реализацией

1. **Donation visual variant:** primary solid или primary-soft. Рекомендация — primary-soft как менее конкурирующий action; solid primary допустим после проверки контраста.
2. **Gallery delete hit-area:** подтвердить технически безопасную внешнюю 44 × 44 px область вокруг существующего 24 × 24 px visible control без изменения расположения.
3. **Compact edit/delete controls:** проверить, можно ли увеличить только hit-area, не меняя визуальный размер и не перекрывая контент.
4. **Review role chips:** утвердить soft background + semantic text вместо яркой рамки.

**Рекомендация:** принять визуальные рецепты как базу; открытые вопросы проверить на реальных скриншотах/рендере до реализации. Ни один вопрос не разрешает менять геометрию страницы.

## 6. Источники реализации, проверенные для этой версии

- `src/features/territory-details/TerritoryDetail.jsx` — banner, metrics, donation, additional info, residents modal, awards, lightbox.
- `src/features/territory-details/TerritoryScreenshotsPanel.jsx` — gallery, upload, delete.
- `src/features/territory-details/TerritoryFeedbackPanel.jsx` — own rating, composer, review cards, replies.
- `src/theme/theme-tokens.css` — theme tokens and shared recipes.

Код и runtime поведение не менялись.
