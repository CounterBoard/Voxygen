# Voxygen Visual Upgrade — итоговая сверка

**Дата:** 31 декабря 2026 года.  
**Статус:** сверка документации, экранных контрактов, shared-component specs и открытых implementation PR.  
**Охват:** Core Screens 01–05, shared component families, PR #284–#297.  
**Важно:** это отчёт о согласованности и состоянии работ, а не команда на слияние PR.

## 1. Итог

На текущем снимке репозитория противоречий, требующих остановить визуальную реализацию, не обнаружено.

Изменения PR #286–#297 соответствуют утверждённому направлению: они уточняют визуальную семантику существующих поверхностей и действий либо добавляют недостающую доступную семантику. В просмотренных diff нет изменения порядка разделов, структуры экранов, расположения блоков, размеров контролов, режимов, сценариев, ролей, разрешений, API, Worker, D1 или бизнес-логики.

**Все 12 implementation PR имеют успешный GitHub Actions workflow на текущем HEAD.** Это подтверждает прохождение настроенной автоматической проверки, но не заменяет E3/E4/E5: свежие runtime screenshots, измерения геометрии и ручную проверку в Telegram Android WebView/TalkBack.

Слияние не выполнялось.

## 2. Защищённые инварианты

Сверка подтверждает сохранение следующих контрактов:

- структура, порядок, вложенность и расположение существующих элементов;
- размеры, отступы, ширины/высоты и scroll composition;
- три режима карты/территорий и текущие переключатели;
- профиль в обычном и accordion-режиме, обе существующие ступени раскрытия;
- территория: баннер, рейтинги, галерея, жители, оценка, отзывы и ответы;
- визуальный каталог: фильтры, двухколоночная сетка, artwork preview и размеры административных контролов;
- события: порядок полей, четыре колонки date/time wheel, размеры строк и viewport, карточки, напоминания и inline editor;
- все текущие условия доступности действий по ролям и состояниям;
- обработчики, значения, запросы, валидация, подтверждения, сохранение и пользовательские данные;
- цвета и значения рейтингов: curator/inspector — mint/green, community/player — violet/purple, gem currency — cyan;
- пользовательские Minecraft-форматирование, баннеры, цвета территорий и загруженные изображения.

Доступные имена, подписи, отношения label/control, aria-describedby, aria-pressed, role=img и явные типы toast меняют семантику для вспомогательных технологий, но не визуальную геометрию или продуктовые сценарии.

## 3. Сверка экранных PR

| PR | Область | Проверенное содержание |
|---|---|---|
| [#286](https://github.com/CounterBoard/Voxygen/pull/286) | Карта и территории | Радиус рамки карты, нейтральное вторичное действие сброса, общие surface recipes для recruitment/rating, контраст текста пустого состояния и foreground выбранного режима. Три режима и поведение карты сохранены. |
| [#287](https://github.com/CounterBoard/Voxygen/pull/287) | Страница территории | Донат переведён из danger в primary-soft; существующие поверхности согласованы с recipes; добавлены доступные имена icon-only действий. Размеры, порядок, рейтинги и сценарии сохранены. |
| [#288](https://github.com/CounterBoard/Voxygen/pull/288) | Профиль | Согласованы base/raised surfaces и умеренная глубина существующих карточек; прозрачные embedded-варианты сохранены; cyan остаётся цветом валюты. |
| [#289](https://github.com/CounterBoard/Voxygen/pull/289) | Визуалы | Согласованы поверхности каталога и административных панелей; добавлены имена действий. Сетка 2 колонки, preview 140 px, reorder 25×25 и edit/visibility/delete 36×36 сохранены. Создание/сохранение намеренно не перекрашено до отдельного решения по контрасту primary. |
| [#290](https://github.com/CounterBoard/Voxygen/pull/290) | Ивенты | Согласованы существующие поверхности; добавлены имена раскрытия/административных действий, имя поля напоминания и aria-pressed у выбора минут/часов. Колонки и геометрия date/time wheel, порядок формы и сценарии сохранены. |

## 4. Сверка shared-component PR

| PR | Семейство | Результат |
|---|---|---|
| [#291](https://github.com/CounterBoard/Voxygen/pull/291) | Status / ScoreBadge | Рейтинг объявлен как именованное изображение; доступное имя содержит источник и значение; декоративный glyph скрыт от accessibility tree. Визуальный вид и смысл рейтингов не изменены. |
| [#292](https://github.com/CounterBoard/Voxygen/pull/292) | Actions | Добавлены доступные имена для добавления жителя и переименования территории; glyphs отмечены декоративными; добавлен type=button. |
| [#293](https://github.com/CounterBoard/Voxygen/pull/293) | Inputs | Field и TextAreaField сохраняют одновременно caller-provided aria-describedby и собственную ссылку на hint/error. Native controls и их поведение не меняются. |
| [#294](https://github.com/CounterBoard/Voxygen/pull/294) | Inputs / Events | Видимые подписи связаны с полями создания, inline edit и main-inspector event management; reminder input получил доступное имя. |
| [#295](https://github.com/CounterBoard/Voxygen/pull/295) | Inputs | Добавлены доступные имена для review/reply/edit полей, theme-access textarea и полей управления территорией. Видимые подписи, размеры и read-only поведение сохранены. |
| [#296](https://github.com/CounterBoard/Voxygen/pull/296) | Status / FixedToast | Известные успешные и warning outcomes получили явные type; тексты, revision, длительности, portal и live-region contract сохранены. Fallback для динамических сообщений оставлен. |
| [#297](https://github.com/CounterBoard/Voxygen/pull/297) | Choice / Segmented | Shared Segmented получил optional ariaLabel; существующая группа выбора источника рейтинга названа «Источник рейтинга». Опции, значения, порядок, индикатор и геометрия сохранены. |

Дополнительная проверка shared families:
- Containers: отдельная миграция не добавлялась искусственно; SurfaceCard и SectionTitle уже соответствуют описанным контрактам в проверенных call sites. Прозрачные embedded-композиции сохранены.
- Identity/Disclosure: AvatarHead и ProfileDisclosure соответствуют существующим контрактам; обе accordion-ступени и режимы профиля сохранены.
- Rich Content: MinecraftText сохраняет пользовательские цвета и форматирование; автоматическая перекраска не выполнялась.
- SelectField и специализированные controls не заменялись generic-компонентами.

## 5. Проверка зависимостей и токенов

Все implementation PR #286–#297 направлены в `main`.

Проверено, что используемые ими recipe tokens уже присутствуют в `main` в `src/theme/theme-tokens.css` (blob SHA `8cb5e372d9aa9e3282ab5f31077ca55a973c7369`). Тот же blob SHA возвращён для ветки Visual Canon. Следовательно, реализация PR #286–#297 не зависит от предварительного слияния PR #284 для наличия этих токенов.

PR #285 остаётся stacked documentation PR: его base — `docs/voxygen-visual-canon`, то есть ветка PR #284. Эта зависимость относится к документации и не меняет base у implementation PR.

## 6. Автоматическая проверка

На HEAD каждого PR найден workflow `Validate Voxygen` со статусом `completed / success`:

| PR | Workflow run |
|---|---|
| #286 | [52856564138](https://github.com/CounterBoard/Voxygen/actions/runs/52856564138) |
| #287 | [52856208401](https://github.com/CounterBoard/Voxygen/actions/runs/52856208401) |
| #288 | [52855782103](https://github.com/CounterBoard/Voxygen/actions/runs/52855782103) |
| #289 | [52855890444](https://github.com/CounterBoard/Voxygen/actions/runs/52855890444) |
| #290 | [52856256838](https://github.com/CounterBoard/Voxygen/actions/runs/52856256838) |
| #291 | [52856498443](https://github.com/CounterBoard/Voxygen/actions/runs/52856498443) |
| #292 | [52856905548](https://github.com/CounterBoard/Voxygen/actions/runs/52856905548) |
| #293 | [52857099042](https://github.com/CounterBoard/Voxygen/actions/runs/52857099042) |
| #294 | [52858358293](https://github.com/CounterBoard/Voxygen/actions/runs/52858358293) |
| #295 | [52858488970](https://github.com/CounterBoard/Voxygen/actions/runs/52858488970) |
| #296 | [52858914241](https://github.com/CounterBoard/Voxygen/actions/runs/52858914241) |
| #297 | [52858801975](https://github.com/CounterBoard/Voxygen/actions/runs/52858801975) |

Это результат CI на указанных HEAD, а не утверждение о прохождении ручной визуальной проверки.

## 7. Состояние PR и слияния

Снимок GitHub на момент сверки:

- PR #286–#297: открыты, не Draft, base `main`; GitHub сообщает `mergeable=true` для каждого.
- PR #284: открыт, не Draft, не слит; GitHub в текущем снимке сообщает `mergeable=false`. Причину по одному этому флагу не классифицируем — перед его слиянием нужно отдельно проверить актуальное состояние конфликтов/mergeability.
- PR #285: открыт, Draft, base `docs/voxygen-visual-canon`; GitHub сообщает `mergeable=true`. Зависимость от PR #284 сохранена.
- PR #285 содержит 65 изменённых файлов, все в `docs/`; application/runtime code в нём не добавлялся.

Ни один PR не был слит, ни одна ветка не перенаправлялась, force-push не выполнялся.

## 8. Оставшиеся проверки и открытые решения

1. **E3 — свежие runtime screenshots:** не выполнены в рамках этой сверки.
2. **E4 — фактические DOM/viewport geometry measurements:** не выполнены в рамках этой сверки.
3. **E5 — ручная Telegram Android WebView/TalkBack проверка:** остаётся pending.
4. Проверить 320/360/390 CSS px, landscape, короткий viewport, клавиатуру, safe areas, focus return, reduced motion и все поддерживаемые темы.
5. Проверить реальные contrast ratios на composited render, особенно primary/white и локальные пользовательские цвета.
6. Решение о цвете create/save действий в Visual остаётся отложенным согласно центральному contrast decision; локально менять warning token запрещено.
7. Warning и success в Vox используют mint family; различие должно оставаться явным через текст и/или icon.
8. Компактные административные icon controls сохраняют текущую геометрию; touch target проверяется отдельно, без самовольного изменения видимых размеров.

Отсутствие изолированного QA runtime не использовалось как предварительное условие для продолжения визуальной реализации. E3/E4/E5 остаются отдельными проверками перед итоговой визуальной приёмкой/релизом, а не основанием искусственно останавливать небольшие code PR.

## 9. Рекомендуемое продолжение

- Не объединять PR автоматически только на основании зелёного CI.
- Провести review каждого PR и сливать небольшими последовательными порциями после отдельного решения владельца проекта.
- После каждого слияния обновлять оставшиеся ветки от актуального `main`, особенно там, где пересекаются `App.jsx`, `Events.jsx`, `CityManagementProfile.jsx` и `TerritoryFeedbackPanel.jsx`, затем повторно проверять CI.
- Не расширять scope ради косметической унификации там, где существующий экран или компонент уже соответствует контракту.
- После интеграции выполнить E3/E4/E5 и зафиксировать фактические результаты; не объявлять визуальный релиз готовым только по CI.

**Финальный вывод:** документация, component contracts и implementation PR #286–#297 согласованы по заявленному объёму. Подтверждённых структурных или функциональных регрессий в просмотренных diff не найдено. Автоматические проверки зелёные; ручная runtime/accessibility приёмка ещё не выполнена.