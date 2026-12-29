# Curtain Studio 0.2

Офлайн-редактор товарных фотографий штор. Откройте index.html в браузере, сохранив рядом папку src. Сервер, сборка и платные API не требуются.

1. Выберите слой слева. Для каждой части изделия используйте отдельное изображение с прозрачным фоном. При загрузке целой шторы скройте демо-вуаль.
2. Перетаскивайте выбранный слой на холсте. Для точной настройки введите число пикселей и нажмите Enter. У загруженного фото пропорции связаны по умолчанию.
3. «К оси карниза» совмещает верх ткани с серединой штанги. «Низ к подоконнику» перемещает ткань к верхнему краю подоконника. Для шторы и вуали выберите «Низ от подоконника» (0 — вровень, отрицательное значение — выше) или «Верх от края кадра». Смена отсчёта не перемещает ткань. Кнопки изменяют положение без растяжения. «Закрепить» блокирует перемещение и размер. «Скрыть» сохраняет исходную непрозрачность.
4. Скачайте товарное фото 1080 × 1080 или нажмите «Сохранить проект» в левой панели. Файл `.curtain.json` содержит все параметры слоёв и оригиналы фотографий, пейзаж и текстуру. Чтобы продолжить работу после перезагрузки или на другом компьютере, нажмите «Открыть проект» и выберите этот файл. Интернет не нужен. Открытие можно отменить кнопкой «Назад»; повреждённый или несовместимый файл не заменяет сцену.

Формат проекта версионирован (версия 1). Для безопасного открытия поддерживаются только вложенные PNG, JPEG и WebP, до 20 МБ, 8192 px по любой стороне и 32 Мп на изображение, суммарно до 64 Мп; файл проекта до 214 МБ. Внешние ссылки не поддерживаются. Файл содержит исходные фотографии, поэтому передавайте его только тем, кому разрешён доступ к ним. Шаблоны по-прежнему хранят только параметры, без изображений.

Для рисованного окна выберите слой «Окно» и переключите «Створки окна». При одной створке остаётся одна ручка справа; высота ручки, пейзаж, размытие, цвет и размеры сохраняются.

Для рисованного подоконника выберите слой «Подоконник» и «Загрузить текстуру»: образец материала заполняет поверхность с пропорциональной обрезкой. «Сбросить текстуру» возвращает текущий однотонный цвет. Как и фотографии, текстуры остаются в текущем сеансе и не записываются в сохранённые шаблоны.

Цвет меняется у рисованных объектов. JPEG со старым фоном не разделяется на слои автоматически. Поддерживаются PNG, JPEG, WebP до 20 МБ каждый. Демо стилизованное.

### Референс

Раскройте «Референс» под 2D-предпросмотром и загрузите PNG, JPEG или WebP
(до 20 МБ, 8192 px по любой стороне и 32 Мп). Фото вписывается по центру
без растяжения; непрозрачность по умолчанию 40 %, масштаб 25–300 %, смещение
в пикселях холста относительно центра (±1080 px). Сброс положения возвращает
100 % и центр, не меняя непрозрачность. Фото можно скрыть, заменить или удалить.
Референс независим от слоёв, Undo и проектов; он не входит в экспорт, не виден
в 3D и сохраняется только до перезагрузки страницы. Ошибочная загрузка не
удаляет предыдущий референс. Все операции локальны.

Проверка: `node tests/reference-overlay-node.cjs` и `python tests/reference_overlay.py`.
При `REFERENCE_DEMO_DIR` браузерный тест сохраняет четыре демонстрационных кадра:
[исходный](docs/reference-demo/01-original.png) · [референс 40 %](docs/reference-demo/02-reference-40.png) ·
[совмещение](docs/reference-demo/03-aligned.png) · [экспорт без референса](docs/reference-demo/04-export.png).

## Экспериментальная 3D-студия

Нажмите «3D-студия», затем «Прямо» или «Справа 30°». Рама, стекло, ручки,
подоконник, цилиндрический карниз и полупрозрачная вуаль — отдельные объёмные
меши. Масштаб исходных слоёв: 5 px = 1 см; это условные, а не измеренные
физические размеры. Белый фон, фиксированное мягкое освещение и перспективная
камера работают офлайн через локальный WebGL без библиотек. Фотографии и
текстуры заменены демонстрационными материалами; точная геометрия плотной
шторы пока не реализованы; управление светом и сохранение 3D-кадров описаны ниже.
При возвращении в 2D исходные слои, изображения, история и проект остаются
без изменений, а ресурсы WebGL освобождаются. Если WebGL недоступен, вернитесь
в 2D и проверьте настройки аппаратного ускорения браузера.

Демонстрационные кадры: [фронтальный вид](docs/3d-demo/front.png) · [вид справа 30°](docs/3d-demo/side-30.png).

### Camera controls (#16)

The top-down plan supports independent mouse/touch dragging of the camera and
its look-at target. Distance is measured from the nearest surface of the scene;
height from the bottom of the scene; lateral offset from its centre. Positive
yaw/pitch aims right/up. The target stays within the scene bounds, and the eye
stays at least 18 cm in front of the nearest object.

The virtual square sensor measures 36 x 36 mm. Focal length is 24-120 mm;
field of view = 2 * atan(36 / (2 * focal length)). «Прямо» returns the frontal
view at 50 mm. The camera and plan are session-only, leaving 2D history intact.

## Разработка

- src/scene.js хранит слои и историю. Координаты в пикселях от верхнего левого угла, непрозрачность от 0 до 100.
- src/render.js рисует холст в порядке слоёв.
- src/tools.js содержит геометрию, выравнивание и переключатели.
- src/editor.js связывает элементы управления, импорт и экспорт.
- src/project.js сохраняет и проверяет переносимые проекты.
- src/3d/launcher.js загружает геометрию и рендер только при открытии 3D-студии.
- src/3d/geometry.js описывает меши, материалы и камеру, src/3d/renderer.js — WebGL-рендер.
- src/style.css содержит стили для компьютера и телефона.

Проект подготовлен с помощью ИИ. Задачи 01–06 реализованы в основе версии 0.2. Точная поправка для нижнего края доступна через поле вертикальной позиции. Для задачи 20 есть стартовый набор проверок. См. ROADMAP.md.

## Проверка

Для запуска автоматической проверки нужны Python, Playwright и Chromium. Из корня проекта выполните

    python -m pip install playwright
    python -m playwright install chromium
    python tests/smoke.py
    python tests/portable_project.py
    node tests/portable-project-node.cjs
    node tests/studio-3d-node.cjs
    python tests/studio_3d.py

Можно задать путь к установленному Chromium через переменную окружения CHROMIUM. Для изменений приложите пример воспроизведения, проверку результата и краткое описание вклада. Используйте только разрешённые для публикации образцы без данных клиентов.

Free camera tests: `node tests/free-camera-node.cjs` and `python tests/free_camera.py`.
Set `CAMERA_DEMO_DIR` to capture five real browser demo images.

### Editor stability checks

Image uploads use the portable-project limits: at most 8192 pixels on either
side, 32 megapixels per decoded image and 64 megapixels across all eight image
slots. Rejected uploads leave the previous scene and Undo history intact.
The newest photo request for a layer wins. If the composition changes while
opening a project, the open is cancelled rather than overwriting the newer
edits; open the file again when ready. The current composition is not
implicitly written to disk.

Regression: `node tests/editor-stability-node.cjs` and
`python tests/editor_stability.py`.

### Curtain rod finials (2D)

Select the drawn curtain rod and choose Round (default), Cylindrical,
Conical, or No finials. Both ends scale with the rod thickness and follow
its length, position, color, and opacity. Uploaded rod photos are unaffected.
The selection supports Undo, presets, portable project files and Canvas
exports. Older presets/projects without this setting default to Round.
The experimental 3D studio continues to use its existing simplified rod geometry.

Regression tests: `node tests/rod-finials-node.cjs` and
`python tests/rod_finials.py`. Set `FINIAL_DEMO_DIR` to capture a comparison
of all four actual rendered previews.

### Camera presets (#17)

The studio provides Front, Left 15 degrees, Right 15 degrees, Fabric detail,
and the existing Right 30 degrees. Full views fit the scene at 50 mm. The
fabric detail uses a 100 mm lens, a 12-degree view and a target inside the
visible fabric mesh. Hide both fabric layers in 2D to disable that view.
The target and distance adapt to the scene dimensions. Selecting a view
updates the plan and all manual camera controls; subsequent manual edits
clear its highlighted button. «Прямо» restores the exact original frontal view.
No mesh or lighting changes are made.

Test with `node tests/camera-presets-node.cjs` and
`python tests/camera_presets.py`. Set `CAMERA_PRESETS_DEMO_DIR` to capture
four real browser screenshots.

### Studio lighting (#18)

The experimental 3D studio includes a movable light on the top-down plan
(yellow diamond). Set its position, distance from the front of the scene
and height from the scene's bottom in centimetres, intensity (0–200%),
temperature (2700–7500 K, with 3200/5000/6500 K presets), source diameter
(1–150 cm) and shadow softness (0–100%). Reset restores the default light
without resetting the camera. Settings are session-only; 2D remains intact.

Two local 1024² (or smaller on limited GPUs) WebGL 1 shadow maps distinguish
opaque blockers and a nearest translucent blocker. The maps are cached
until the light's position changes. A size- and blocker-distance-dependent
PCF filter approximates soft shadows; white-balanced RGB, distance falloff,
ambient fill and a highlight shoulder preserve visible fabric folds.
This is not a physically complete area-light or multilayer scattering
simulation: glass transmits the key light, translucent shadow opacity is
approximate, and there is no wall/floor shadow outside the scene's geometry.
The preview background remains pure white.

Tests: `node tests/studio-lighting-node.cjs` and
`python tests/studio_lighting.py`. Set `LIGHTING_DEMO_DIR` to capture
five real preview screenshots.


### Named 3D scenes and photo export (#22)

In 3D mode, use **Сохранение и экспорт** below the camera view.
Enter a name and choose **Сохранить новую**. Select a saved scene to open,
rename, update or delete it (overwrite/update/delete ask for confirmation).
Up to 30 named snapshots are stored locally in a separate versioned
localStorage key. They restore product geometry from the original layer
parameters, exact camera eye/target/focal length, light settings, background
mode and room materials, independently of whatever is now open in 2D.
The 2D project, presets, history and original photos are not modified.
The existing 3D preview uses simplified geometry and does not render imported
2D photographs or textures; those files are not stored in these snapshots.
The format has an optional versioned fabric-settings adapter for the separate
fabric module (#42); it captures and restores that module's parameters when
the module is present. A scene requiring a missing module is rejected safely.
These scenes are browser-local, not portable .curtain.json files.

Choose PNG, JPEG or WebP, 1080/2048/3000 square pixels, and (for lossy formats)
10–100% quality. **Скачать фото** renders the same camera at the actual
requested resolution using the existing WebGL renderer and shadow maps, then
restores the preview size. It downloads only the camera bitmap; no overlays,
plan or controls. The background is opaque in all formats. If the device
cannot allocate the requested framebuffer or the browser lacks a requested
encoder, the operation reports an error instead of downloading a wrong file.
Large renders may take longer on software WebGL. Shadow maps keep their
existing resolution, so higher output resolution does not add shadow-map detail.

Tests: `node tests/scene-export-node.cjs` and
`python tests/scene_export.py`. The latter checks persistence across reloads,
pixel-exact 1080 PNG exports, real larger JPEG/WebP dimensions and unchanged
2D state, and writes demo images to `docs/scene-export-demo` (override with
`SCENE_EXPORT_DEMO_DIR`).


### Room background (#19)

In 3D mode select White background (default catalog mode) or Room interior.
The room includes an actual recessed opening, plastered back and side walls,
a floor and skirting. Choose one of five wall palettes or a custom HEX color,
four procedural floors (light oak, natural oak, walnut or gray), and a
skirting color. Room settings survive mode changes within the studio session;
camera, optics, light, product geometry and the 2D editor are preserved.

Room meshes are uploaded once, independently of the product camera fit.
Switching to the catalog removes all room draw calls and shadow casters;
switching back restores the same room and materials. The room extends camera
and light depth clipping when necessary, without changing the product field
of view or the light controls. The shadow map's angular coverage remains
product-sized, so shadows are concentrated around the product instead of
the entire room. This is an open-front, ceiling-free studio set with
inward-facing floor and side walls; extreme camera poses can view through
these cutaway surfaces. The materials are lightweight procedural
approximations, and no furniture is included.

Tests: `node tests/room-background-node.cjs` and
`python tests/room_background.py`. Set `ROOM_DEMO_DIR` to capture
five real 1080 × 1080 canvas previews.
