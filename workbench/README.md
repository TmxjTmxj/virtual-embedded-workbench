# 嵌入式工作台

Windows 本地嵌入式仿真工作台。新建工程可选 UNO R3、Nano Classic、Mega 2560 Rev3、Pro Mini 3.3 V、Pro Mini 5 V、Duemilanove、STM32F407G-DISC1、NUCLEO-F401RE、STM32F103C8T6 Blue Pill、Raspberry Pi Pico 和 CAT 专用载板。器件目录包含 32 个模型条目，具体引脚和外设覆盖以板卡能力面板为准。

## 打开

安装 Node.js 22 或更新版本后双击 **start.cmd**，或在本目录执行 **npm.cmd start**，再打开启动窗口列出的地址。默认使用 **http://127.0.0.1:4173**。启动器会复用同一构建的本机服务，默认端口被其他服务占用时会选择相邻端口。浏览器按端口分别保存工程，恢复默认端口即可打开原地址下的保存项。AVR 和 Pico 执行器可离线运行，三款 STM32 的虚拟运行需要项目内配置 Renode 1.17.1。

首页在模型树、3D 装配、原理图、引脚图和属性面板间同步选择。方向立方体的上、前、右三面切换对应的正交视图，视口工具条的立方体按钮恢复轨道视图。「文件」可打开内置示例和本机工程，「硬件」模块可打开器件库及接线工具。「结果」树可打开归档的只读装配，底部「仪器」可查看采样值和拖动 A/B 游标。「窗口」菜单提供主题切换、恢复布局和组件预览。

F407 和 F401RE 的「引脚图」按实体排针分组。可按端点、MCU 管脚或座号搜索，例如 `PB10` 或 `CN10.25`。编辑跳线时先选起点或终点，再在引脚图点选接点。F401RE 的 D6 与 Morpho 上的 PB10 是同一电气节点，两处可分别接线和探测。

源码编辑器支持行号、语法着色和编译诊断。打开「问题」并选中诊断可跳转到对应源码行。「固件」可构建 AVR 草图或 STM32、Pico 单文件裸机 C，分别产出 HEX 和 Arm ELF。Arm 目标通过本机 Arm GNU 工具链和板卡链接脚本构建，启动代码可沿用模板。现有 CMake、Cube 工程和探针操作从「实物」模块进入。

切换到「接线」模块后点击「接线」，可在 3D、原理图或端点列表选择主板引脚和器件端子。自由装配在端子之间直接接线，同一端子可接多根线形成公共电源或地线。使用面包板时，器件端点映射到同一联排的空孔。3D 和原理图读取同一网表。

在「操作日志」导出装配回放，并从「文件」导出同一工程。以下命令会检查工程身份及每一步的端点和参数，输出一个新的工程文件。

```powershell
node scripts/replay-assembly.mjs project.json workbench-assembly-log.json replayed.json
```

自编固件调用本地 Arduino CLI 1.3.1 和 Arduino AVR core 1.8.6。本机具备依赖时可断网编译；在另一台 Windows 电脑上首次配置时，执行 **powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\setup-toolchain.ps1**。只在本项目目录安装工具。工作台只监听本机回环地址。

## 选板、装配与保存作业

1. 「新建工程」默认选择「自由装配 · 无面包板」。选好主板后，在「添加器件」填写 X、Y 高度、Z 和平面旋转。选中主板可「调整主板位置」，选中器件可编辑安装位置。位置变化会带动导线，电气连接由稳定的端子编号保存。自由装配当前使用一个主控制器。
2. 需要插孔搭建时，在「装配基板」主动选择 170 孔或 630 孔面包板。「按钮与外接 LED」模板预接电阻、LED 和按钮。旧工程保留原孔位和接线。工程 v6 保存板卡、器件、位置、配合及固件，仍可打开 v2–v5 UNO 工程。装配修改可撤销、重做。
3. 「作业结果」可同时打开两次仿真，按同一虚拟时间选择引脚和某个 LED 支路。游标可定位边沿、串口或总线事件，点开验收明细可查看期望、实测、时刻及目标器件，进一步打开历史作业的接线副本并定位网络。F407 运行完成后单独报告验收通过、失败或未验收。结果保留工程快照、固件来源及摘要、工具版本和输入。导出包含保留区间；具备完整输入的 UNO 作业支持 60 秒内的 CLI 重放。

```powershell
node scripts/run-project.mjs .\run.json '@replay'
```

用「仿真模型与精度」打开 100 件 / 200 线夹具，可检查三视角拾取或运行两组各 5 次的装配性能测试。完成后可导出逐轮记录。630 孔面包板布局包含独立的五联孔组，中槽隔开两半。

## 从空白工程手动装配

在 3D 中选中一个零件后，点「移动」或按 W，拖动轴或轴间方块。点「旋转」或按 E 后拖动圆环。自由零件可以上下移动和绕任意轴旋转，已配合的从动件及导线会一起更新。固定件保持原位，铰链和滑动件只按允许的方向及限位试动。可切换世界轴、局部轴、参考网格和仰视。打开「吸附」可用 1 mm 或 15° 步距。拖动中按 Esc 取消，松开后可一步撤销或重做。

1. 新建「自由装配 · 无面包板」工程，在「添加器件」中加入电子模块。在「3D 装配 → 配合」中加入按尺寸生成的安装板、圆轴、套筒或方块，也可以导入 STEP、STL、OBJ。STEP 在本机浏览器转换为网格。导入时可选 Y/Z 向上和缩放。每个零件最多容纳 24,000 个三角面，单工程合计 42,000 个。
2. 在「配合」中选中底座并固定，按 M 或点视口「配合」。先拾取基准件，再拾取从动件。在重合、距离和平行模式中选平面，同心模式中选圆柱侧面。视口高亮整块识别面，按住 Alt 可拾取前方零件后面的零件，也可以直接输入局部 XYZ 和方向作为基准。确认前可交换两端、反向、暂时隔离两件，并查看装配预览、间距、角度和剩余自由度。
3. 用「应用并继续」保留第一基准，连续装入其他零件。一个从动件可叠加多条标准配合，例如同心后再用端面重合限位。可通过零件的「查看配合」定位关联约束，也可从装配树编辑、停用、恢复或移除。标准配合支持引用多个零件的无环关系，冲突时保留原装配并显示原因。刚性、铰链、滑动仍可单独使用，后两个支持行程限位。导入模型按文件作为一个刚体，表面从三角网格识别。闭环约束、精确 CAD 几何和实体干涉检查待覆盖。
4. 用「接线」连接板卡与器件，编译或载入固件后运行。支持采集 RC 舵机脉宽的目标板可以将铰链绑定到工程中的舵机。收到有效 PWM 时，3D 关节按指令在设定的角度区间内运动。读数可在「配合」中选择从动件查看。模式、模型和配合随工程保存，并可用操作日志回放。

[SOLIDWORKS 配合与自由度](https://help.solidworks.com/2022/english/solidworks/motionstudies/c_degrees_freedom_motion.htm) · [OCCT STEP 转换](https://github.com/kovacsv/occt-import-js)

## 导入板卡和器件

1. 打开「文件 → 新建工程 → 导入板卡文件」。选择 KiCad `.kicad_pcb` 或工作台 `.board.json`。KiCad 导入读取一个 `Edge.Cuts` 外框及其内部开孔，支持直线、矩形、多边形、圆、圆弧，并转换封装焊盘的坐标和朝向。
2. 选择兼容板型，可用已内置的 AVR、STM32 或 Pico 目标。在焊盘映射中确认逻辑引脚和物理焊盘，例如 `D2=J1.2`。可搜索位号和网络，使用文件中的网络名补全建议。确认「同名 KiCad 网络按板内导通处理」后，同一网络的已映射焊盘会在板内连通。保存后从该板创建工程，继承基础板型的 MCU、供电定义和编译目标，使用已映射的端点接线。
3. 打开「器件库 → 导入器件包」，选择 `.part.json`。器件包引用内置行为模型并定义名称、丝印、颜色、引脚标签、孔距和可选初值。像内置器件一样选择起始孔、方向和值，再接线和编译。导出的工程和作业会携带使用的板包与器件包。

[示例 KiCad 板](examples/custom-models/trainer.kicad_pcb) · [板包示例](examples/custom-models/trainer.board.json) · [器件包示例](examples/custom-models/470-ohm.part.json)

板包 v1 使用 `workbench-board`，尺寸、轮廓和焊盘坐标为毫米，`pads` 的键使用兼容板端点名。器件包 v1 使用 `workbench-part`，`base` 为内置行为 ID，`offsets` 以 2.54 mm 孔距为单位，保持基础模型引脚顺序。自定义 ID 以 `custom:` 开头。可在界面重新导出板包和器件包；用新文件修订模型后，已保存的工程仍保留创建时的定义。

KiCad 导入覆盖板框、开孔、映射焊盘，以及选择启用的同网连通。板载器件的行为需要显式建模。器件可用范围取决于实际映射的供电和总线引脚。

## 复用装配包

「模型 → 导出装配包」保存器件、位置、参数、自定义模型、导线及通用机械配合。新建采用同类布局的目标工程，导入后映射源板引脚。自由装配采用 X 方向毫米偏移，面包板装配采用行偏移。在主板上建立了机械基准的装配包复用到同型号主板。包含作为从动件的主板或原版专用插座的工程，请用「导出工程」保存。工作台检查端点、机械配合和电源网络，通过后加入整组，支持一次撤销。

用 [按钮与外接 LED 装配包](examples/custom-models/button-led.assembly.json) 可在空白的 170 孔 Pico 工程中复验。将 UNO 的 D2、D9 映射到 GP2、GP15，地线映射到 GND，然后使用 Pico 按钮模板的源码编译运行。

## CAT 电子狗开发目标

若要在整机联调的原版载板视图显示外壳，把你从原作者处取得的 v1.1 STEP 转为本机资产，再重新构建。示例为 PowerShell。

~~~powershell
node scripts/convert-cat-step.mjs 'C:/path/to/CAT-v1.1.step' assets/cat-body.json
npm.cmd run build
$env:WORKBENCH_CAT_SOURCE = 'C:/path/to/deskpet-dev'
npm.cmd start
~~~

在「文件 → 新建工程」选择「CAT 电子狗载板」，从空白自由装配开始。板卡对应本机 CAT 目录中 2025-02-11 的嘉立创合成底板和 2 月 17 日的 `deskpet-dev` 主控源码。在通用 3D 装配中导入外壳，加入电子器件，建立配合和接线。用「整机联调」编译、发送串口指令并测量输出。自由装配模式采用模型供电端点，电池、开关和充放电实体行为仍以原载板验证及实测为准。已有原版载板工程可以继续从工程文件打开。V1.2/V1.2.1 改过供电滤波、语音插座和串口丝印，按该版资料另外建模。[原作者项目](https://oshwhub.com/sngelswyh/stm32-smart-desktop-pet) · [v1.1 教程](https://www.bilibili.com/video/BV17hAaeXEY4/) · [v1.2/v1.2.1 教程](https://www.bilibili.com/video/BV1XRhyzGE2E/)

| 位置 | v1.1 实物连接 |
| --- | --- |
| BAT、SW1、U6、H23 | 3.7 V 电池经 SW1 进入 U6 充放电模块。U6 的 5 V 输出并联到两组 H23 舵机供电排针及核心板。核心板稳压输出 3.3 V |
| H25/H26 | 舵机的信号线分别接左前 H26.1/PA0、右前 H25.5/PA1、左后 H26.2/PA2、右后 H25.4/PA3、尾巴 H26.3/PA6。H25.3 也是 PA6 |
| H10 | 四芯线至 1.3 寸 OLED，按 PCB 端点顺序为 GND、3.3 V、PB8/SCL、PB9/SDA |
| H11 | 蓝牙模块取 3.3 V、GND，模块 TX 走 H11.3/PB11，模块 RX 走 H11.4/PB10。此处使用实际 PCB 铜箔，PDF 原理图的串口两脚与它有出入 |
| U8、MIC、SPK | 插 SU-03T1，麦克风和喇叭分别接 MIC、SPK。实际 PCB 的 U8.5/B7 和 U8.6/B6 接 STM32 PA10 和 PA9 |
| H18 | CH340 下载主控用。H18.2 连 PA10，H18.3 连 PA9，H18.4 是 GND。以 v1.1 实物丝印和断电导通为准 |

1. **焊接与验电。** 按原作者 v1.1 丝印先焊贴片阻容、LED，再焊插座、开关和充放电模块。插核心板前检查短路、极性和排针焊点。舵机先拔下，接电池并合 SW1，验 U6 的 5 V，再验核心板的 3.3 V。原作者记录了多路舵机同时动作导致供电跌落与复位的情况。当前工作台用标称电源通断做验收，压降和实际负载须测量。[v1.1 焊接与电源](https://www.bilibili.com/video/BV17hAaeXEY4/) · [原作者的供电复盘](https://www.bilibili.com/video/BV1XRhyzGE2E/)
2. **主控和语音分别烧录。** 在「整机联调」编译并下载主控 HEX。拔下语音模块及 USART1 转接线，CH340 TXD 接 H18.2，RXD 接 H18.3，两端共地。用 3.3 V TTL，目标板独立正常供电，CH340 不接 H18.1 的 5 V。设 BOOT0=1、BOOT1=0 后复位，用串口工具写入并校验 HEX，再让 BOOT0=0 并复位运行。烧语音时将 SU-03T1 独立接 CH340，TXD 接 B6、RXD 接 B7，共地，官方升级工具等待设备后给语音板上电，使用该模块的串口升级镜像。[STM32 AN2606](https://www.st.com/resource/en/application_note/an2606-introduction-to-system-memory-boot-mode-stmicroelectronics.pdf) · [SU-03T 模块烧录](https://help.aimachip.com/docs/offline_su03t/offline_su03t-1gbc6ue1ppi4l)
3. **核对语音版本。** 本机新语音镜像的运行 UART 为 B0 TX、B1 RX。旧载板 U8 的 B0/B1 没有接到主控，直接用旧插座应当收不到指令。若用这份镜像，在工作台选「B0/B1 转接」，实物把 B0 接 PA10，B1 接 PA9，并共地。原插座直插的另一种匹配方式是使用已配置 B7 TX、B6 RX 的旧板运行镜像。这里的 B0/B1 是该镜像的运行引脚，步骤 2 的 B6/B7 是模块升级接口。蓝牙在配对后以 9600 8N1 向本工程的 USART3 透传动作字节。
4. **整机装配。** 接 H10 显示、H11 蓝牙、MIC/SPK 和各路舵机。用五个 SG90 180°，先空载回中，断电后按原作者示范装舵盘和腿，再悬空单路检查方向和间隙。面朝 OLED 定义前方，四腿左右成对，尾巴是独立第五路。工作台导入本机 8.9 STEP 底座并标出与 v1.1 PCB 对应的四个 Ø1.8 mm 钻孔，中心距 72 × 48 mm。板高、舵机落位、紧固件和干涉需实测。[原作者的模型与整机组装章节](https://www.bilibili.com/video/BV1XRhyzGE2E/)

公开版保留 CAT 载板适配和联调工具。本机主控源码目录通过 `WORKBENCH_CAT_SOURCE` 指定。外壳 STEP 和固件请从上面的原作者项目获取。在 3D 装配中可直接导入 STEP。首次编译成功后可以编辑 `main.c`，并导出经 Flash 装载区间检查的 HEX 或 ELF。其他主机设置 `WORKBENCH_CAT_SOURCE` 指向对应源码，必要时设置 `WORKBENCH_PYTHON`。可用 `python scripts/extract-cat-carrier.py --native <合成板.epro>` 重新提取插座和钻孔。仿真使用真实主控代码、软件 I²C 和定时器，语音及蓝牙在模块串口边界注入动作指令。

### 整机试动与输入输出

自由装配的「整机联调」同时显示 3D 装配和输入输出。工作台默认选用已接通的串口通道，手动选定后按所选通道工作。可以查看字节到达时间、后续脉宽变化、有效舵机和受驱动的铰链数。真实 OLED 帧也显示在 3D 部件上。暂停后可以加入指令并按「单步 20 ms」逐步观察，继续后恢复连续采样。通用 AVR/Pico 暂停后单步每次 4 ms，常驻 STM32 GPIO 会话通常每次 5 ms。当前机械验证覆盖关节与电气输出，整机在地面上的位移、碰撞和载荷由后续物理验证覆盖。以下专用关节和拆装操作适用于已保存的原版载板工程。

- 「整机联调」显示 STEP 底座、载板、核心板和可拆装器件。可以选中、定位、单独查看或用爆炸视图调分离距离。「拆下」与「安装并接线」同步工程里的器件和插线，重接后重新运行固件。
- 「抬头试动」将 OLED 头部转到 25°，滑杆可在 −15° 到 35° 调整。这个俯仰铰链是工作台内的扩展试装。原版主控只提供四腿和尾巴共五路 PWM。腿和尾巴可跟随固件，也可单独试动，关节预览位置和实机干涉仍需实测。[Fusion 转动副与关节限位](https://help.autodesk.com/view/fusion360/ENU/?contextId=ASM-REF-JOINT)
- 选中器件后打开「装配基准」，可以保存 X/Y/Z 偏移。转动件还可以校准局部轴向、零位、最小角和最大角。参数随工程、装配清单和操作记录保存，支持撤销、重做和恢复默认。校准改变机械试装和固件驱动的 3D 映射，五路 PWM 仪表继续显示实际固件输出。[Fusion 关节驱动](https://help.autodesk.com/view/fusion360/ENU/?contextId=ASM-REF-DRIVE-JOINTS) · [活动范围](https://help.autodesk.com/view/fusion360/ENU/?contextId=ASM-JOINT-LIMIT)
- 运行后点「输入输出」，切换 USART1 或 USART3，用常用动作按钮、HEX 或 ASCII 发送。比如 HEX `31 44` 依次发送站立和开灯，ASCII `0` 对应坐下字节 `0x30`。每次最多 16 字节，逐虚拟时间步注入。页内记录 RX 是否注入与 MCU TX 字节，显示 OLED、PB0/PB1 占空比和五路舵机 PWM，可导出记录。原装固件通常只接收动作，TX 显示实际发出的字节。
- 「运行验收」在所选通道依次发送站立、坐下、开灯、关灯，验证五路脉宽、OLED 换帧和两路灯光占空比。结果列出实际读数。收到指令但输出超时记为失败，串口注入被拒绝时记为受阻并停止剩余步骤。导出的 JSON 包含逐项判据、实测和虚拟时间。[Renode UART 测试](https://renode.readthedocs.io/en/latest/basic/renode-testing-api.html#uart)

下面的命令可复验固件联调。第一条命令的输出文件须是新路径。

```powershell
python scripts/build-cat-firmware.py '<本机 deskpet-dev 路径>' .\CAT-Workbench.elf
node scripts/check-cat-firmware.mjs .\CAT-Workbench.elf
$env:WORKBENCH_TEST_CAT='1'
node --test --test-concurrency=1 tests/cat-live.test.mjs tests/cat-motion.test.mjs
```

专项测试核对 HEX 与 ELF 的 Flash 字节、SW1 断电、旧载板直插新语音模块不通、转接恢复、OLED SDA 和前腿 PWM 断开。浏览器可对照 3D 装配、孔轴预览、表情与五路 PWM。

## 内置验证案例

| 示例 | 工程操作与验证 |
| --- | --- |
| UNO · 温度报警 | 用温控曲线测同一 LED 的电流。断回线时即使 GPIO 仍为高，验收也失败。用命令中的 `thermal-open`、`thermal-d6-old`、`thermal-d6` 分别复验断线、D6 旧固件和 D6 修正版 |
| UNO · I²C 温度显示 | LM75B 与 128×32 SSD1306 共享总线。使用 Adafruit SSD1306 2.5.13 原版驱动。正常、SA0 错接、传感器 SDA 断线分别显示温度条、黑屏、故障线 |
| UNO · SPI 25LC256 | 通过硬件 SPI 写页尾、等待忙期并回读。SPI 面板显示片选阶段的 MOSI、MISO 与接线诊断。断 MISO 时 MCU 读回失败，断 MOSI 时存储器未收到写入 |
| UNO · RC 舵机 | D9 发出约 1.2 / 1.8 ms 的脉冲，检查器显示位置指令，3D 转轴据此更新。断信号和断供电分别报告 |
| F407 · 外部中断与 LED | 使用 Renode 1.17.1、预编译 Arm ELF。PB1 的 3.3 V 脉冲触发 EXTI1，PE7 驱动 LED，USART2 输出日志。可改接线并运行，再在同一时间比较电流 |
| F407 · FreeRTOS 环境记录仪 | FreeRTOS 11.1.0 运行采集与显示两个任务。I²C1 的 PB6/PB7 连接 BME280 和同一 SSD1306 显存模型。拔传感器 SDA 后重新运行可见故障线，恢复接线再运行回到采集。作业保存中断、总线字节和寄存器快照 |

```powershell
.\setup-renode.ps1
node scripts/run-project.mjs --example thermal '@alarm'
node scripts/run-project.mjs --example i2cDisplay examples/i2cLogger/display-acceptance.json
node scripts/run-project.mjs --example spiStorage examples/spiStorage/acceptance.json
node scripts/run-project.mjs --example servoPosition examples/servoPosition/acceptance.json
node scripts/run-project.mjs --example f407Button '@button'
node scripts/run-project.mjs --example f407Environment '@environment'
node scripts/run-project.mjs --example f407SensorOpen '@environment-fault'
node scripts/run-project.mjs --example f407Environment '@environment-breakpoint'
```

F407 板图为引脚示意，器件支持以新建工程的板卡说明和 `src/boards.mjs` 为准。F407 GPIO、支路量按作业步进采样。I²C 记录事务字节及所属的 50 ms 虚拟窗口，USART2 文本按作业结束时间归档。BME280 示例验证温度读取和显示，湿度、压力、I²C 位级时序和同次运行热插拔仍待覆盖。安装好 Arm GNU 工具链后可用 `.\build-f407.ps1 -DownloadFreeRTOS` 重建两份 ELF。

三款 STM32 的 GPIO 工程可运行实时会话，并在 3D 或「读数」操作按钮。会话以最多 5 ms 虚拟时间步进，支持暂停、继续和复位归档。F407 的 P1/P2 有 78 个建模数字 GPIO。F401RE 的 Arduino 和 Morpho 有 68 个可接 GPIO 端点，对应 46 个 MCU 管脚。固件可配置数字输入、推挽和开漏输出，板级求解考虑名义 40 kΩ 内部上下拉。外来板包只需映射实际使用的 GPIO 和地端，选择哪一个 3.3 V 排针供电由板包决定。Blue Pill 当前覆盖数字 GPIO 和 USART1 发出，ADC 与总线外设仍待接入。[ST F407 排针表](https://www.st.com/resource/en/user_manual/um1472-discovery-kit-with-stm32f407vg-mcu-stmicroelectronics.pdf#page=26) · [ST Nucleo 排针表](https://www.st.com/resource/en/user_manual/dm00105823-nucleo-f401re-user-manual-stmicroelectronics.pdf#page=59) · [ST MCU 引脚数据](https://github.com/STMicroelectronics/STM32_open_pin_data)

GPIO 批量验收与实时会话共用排针采样。F407 的混合 I²C 工况仍使用独立的事务级执行路径。F401RE 的 A4/A5 使用 PC1/PC0，D0/D1 使用接到外排针的串口焊桥配置。两板图上的时钟专用端按所选布局显示，板载调试器、音频和 USB 电路暂未纳入外部电路求解。旧工程 JSON 可重新打开，旧模型版本的作业仍可查看归档，精确重放要求匹配原板卡模型版本。

在配置 Arm GCC 和 Renode 后，可用实际编译的固件复验 F407 的 PD6→PA4 开漏驱动、F401RE 的 A0→PB10 推挽驱动，以及断开 LED 后的负例。

```powershell
$env:WORKBENCH_TEST_ARM='1'
$env:WORKBENCH_TEST_RENODE='1'
node --test --test-concurrency=1 tests/stm32-headers.test.mjs
```

Pico 当前运行单核裸机 ELF，要求 Cortex-M0+ 的向量表位于 XIP 起始地址。已验证 GPIO、UART0 发出、GP26–GP28 中的 GP26 模拟采样，以及 GP4／GP5 上的事务级 I²C0。UF2、多核、USB 和 PIO 工作流仍待接入。

在本目录运行 `node scripts/probe-renode-session.mjs` 可独立复验单进程步进与 GPIO 输入。可加一个尚未存在的 JSON 路径，导出冻结作业。

需要重编 UNO 的 I²C 显示固件时，在项目的 Arduino 用户库目录安装 Adafruit SSD1306 2.5.13、Adafruit GFX 2.0.0 和 BusIO 1.17.4，执行 `npm.cmd run firmware -- i2cDisplay`。[Adafruit SSD1306 驱动](https://github.com/adafruit/Adafruit_SSD1306) · [Adafruit 128×32 OLED 模块](https://www.adafruit.com/product/931)

SPI 模型覆盖主机模式 0/3、MSB、25LC256 供电与片选、字节传输、写入忙期和回卷。舵机模型覆盖供电及控制脉宽。器件边界与对照资料见 [SPI 与 PWM 复验](../tasks/continuation-2026-11-29.md#器件与工况)。

## 本地 AI 修复换脚

执行 `.\setup-repair-model.ps1` 将固定版本的 llama.cpp 与 Qwen Coder 模型配置在项目内。可改接温控 LED、SPI 片选或舵机信号，再从固件区选择「锁定接线并用 AI 修复」。例如将舵机从 D9 改接到 D5。工作台核对模型提案和锁定端点后修改对应引脚常量，实际编译并用同一套工况验收前后结果。可看源码差异、作业和报告，也可撤销这次固件变更。

```powershell
node scripts/repair-thermal.mjs --demo .\thermal-repair.json
node scripts/repair-thermal.mjs --demo=spiStorage .\spi-repair.json
node scripts/repair-thermal.mjs --demo=servoPosition .\servo-repair.json
node scripts/repair-thermal.mjs --replay .\servo-repair.json
node scripts/replay-proposal.mjs ..\tasks\implementation-evidence\assembly-proposal.json .\replayed-assembly.json
```

## STM32 实物开发

1. 在顶部选择「STM32 实物」，点击「检查开发环境」。优先识别本机 CubeCLT 目录内的 Arm GCC、GDB、CMake、Ninja 和 CubeProgrammer，另显示 CubeMX、CLion 和 ST-LINK GDB Server 的安装状态。其他机器可在启动前用 `WORKBENCH_CUBECLT`、`WORKBENCH_CUBEMX`、`WORKBENCH_CLION` 指定位置。CLI 还支持 `WORKBENCH_CMAKE` 与 `STM32_PROGRAMMER_CLI` 覆盖路径。
2. 输入自己信任的 CubeMX/CMake 工程根目录。须包含 CMakeLists.txt 与可用配置预设。一个项目仅有一份 .ioc 时，面板显示预期芯片和固件包。源码面板保存到原工程文件，磁盘版本变化会阻止覆盖。可启动 CubeMX 并在其中打开面板标出的 .ioc，也可用 CLion 打开工程根目录。
3. 选择配置预设后编译。CMake 使用独立的构建目录，不改写工程原有构建缓存。工作台用官方 File API 找到真实 Arm ELF，显示装载区间和 SHA-256；可导入其他工具已编译的 .elf。原生工具的构建日志给出 ELF 实际输出目录。
4. 先按实物丝印和探针手册录入 SWD 与外设接线，可导出 CSV。连接探针和给目标板供电后扫描，再选定探针读取目标。当前用 Hot Plug 读取，不主动复位。芯片 ID 和 Flash 容量由 CLI 返回，连接失败时保留原始工具输出。
5. 选 ELF 并核对实物芯片与项目芯片。工作台检查 Arm ELF 装载地址是否落在目标内部 Flash，确认窗列出固件摘要、探针序列号、芯片 ID 和电压。明确点击「写入并校验」后才调用 ST 工具。复位为单独选项。设备 ID 属于芯片系列，需核对实物型号和板卡，避免用同一探针切换到同系列其他板。
6. 切到「实物串口」，选波特率和系统串口。支持 Chrome/Edge 的 Web Serial 时可读取实际字节。SWD 探针本身是否提供虚拟串口取决于型号与接线。源级单步需要在 CLion/外部调试器继续配置已安装的 GDB 和 GDB Server。

参考 [STM32CubeProgrammer 命令文档](https://dev.st.com/stm32cube-docs/prog/2.23.0/en/docs/markup/CubeProg_Command_Lines.html)、[CMake File API](https://cmake.org/cmake/help/latest/manual/cmake-file-api.7.html) 和 [CLion 本地工程入口](https://www.jetbrains.com/help/clion/opening-files-from-command-line.html)。当前使用本机 F407 既有工程的临时副本验证构建。本轮未枚举到实物探针。

## 从空工程搭面包板

在「新建工程」选择 Arduino UNO R3，并将「装配基板」设为紧凑或长型面包板。从器件库选起始孔、方向和参数，然后点击「添加元件」。紧凑面包板上限为 48 件、70 根跳线，长型面包板上限为 120 件、220 根跳线，实际数量取决于可用端点。v2–v4 工程的初始环境为 25 °C。

| 器件 | 仿真行为 |
| --- | --- |
| 电阻、10 kΩ 线性电位器 | 任意有效阻值、串并联、分压；运行中可调滑端。0% 偏向引脚 1，100% 偏向引脚 3。 |
| 红色与绿色 5 mm LED | 各自的支路电流驱动各自亮度；反接时按截止处理。 |
| 1N4148 二极管、陶瓷电容 | 分段近似的导通和截止，配合其他器件可作整流、限位和 RC 充放电实验。 |
| 常开按钮、LM35 | 按钮可逐个刺激，LM35 在有效供电时向模拟节点输出 10 mV/°C。温度器件默认共享环境，也可选用独立温度输入。 |
| 24LC256 EEPROM、LM75B | 同一 I²C 总线上的存储与数字温度器件。外设应答取决于实际线网、供电、地址脚和上拉。 |
| ADS1115、BH1750 | ADS1115 支持量程、采样率、单端／差分和地址脚。BH1750 接受指定的照度输入并按模式更新时间。通过实际 MCU 固件验证采样和掉线。 |
| SSD1306 OLED | I²C 事务更新 128×32 显存，检查器显示固件写入的像素。供电恢复时重置显存，SA0 选择 0x3C 或 0x3D。 |
| 25LC256 SPI EEPROM | 通过 SPI 片选和实际孔位收发，验证读写、状态查询、忙期和页边界。 |
| RC 舵机 | 根据接收到的 GPIO 脉宽显示位置指令及供电或信号状态。 |

固件区可以载入 Arduino INO 源码再用本机 CLI 编译，也可载入针对 ATmega328P 构建的 Intel HEX。HEX 校验记录和 Flash 地址，芯片型号须由编译目标保证。右侧电压探针可从列表或直接从 3D 画布选取测点，电压以 UNO 电路地为参考。逻辑波形支持选择三个数字或模拟复用引脚，时间窗为 2、20 或 500 ms。VCD 保存最近 16,000 个边沿，时间单位 1 ns，电平不确定记为 X。输出边沿由 AVR 周期产生，外部输入按电路求解时刻更新。

## 实时环境与工况

1. 选择「温度报警器」并运行。在 3D 视口的温度框或「工况」页直接输入温度，按 Enter 或移开焦点应用，也可拖动视口滑杆。在「环境与激励」看器件输出，在「仿真读数」或「串口」确认 LED、A0 和固件反应。LM35 显示仿真网表求得的输出电压，LM75B 显示按转换周期更新的温度寄存器。每个器件可选择「跟随环境」或「独立输入」。零度和负温均可输入，单电源 LM35 模型输出在 0 V 截止。
2. 在「温度工况」选择「阶跃保持」或「线性插值」，用时间表编辑温度，或导入 [回差试验 CSV](examples/thermal/temperature-profile.csv)。文件列为 `time_ms,temperature_c`，时间用整数毫秒，从 0 开始严格递增，温度为 −55 至 125 °C。支持最多 200 点，末点不超过 3,600,000 ms。工况从仿真 0 ms 重放，暂停时保持虚拟时间，末点之后保持。修改时间表前先复位。新导入工况默认使用线性插值，已选择阶跃的工程保留阶跃。
3. 「导出测量 CSV」保存实际运行的虚拟时刻、环境、器件输入、LM35 输出电压或 LM75B 寄存器、D9、LED 总电流和当前电压探头。常规采样约每 16 ms 一次，保留最近 4,096 点。该记录用于环境测试，快速数字边沿仍用逻辑波形与 VCD。
4. 按钮可设置 1–1,000 ms 的虚拟脉冲，电位器可输入 0–100% 或拖动。按钮与电位器按器件实例定位，同一类型可以独立控制。

按 `1` 切到轨道视图，按 `2` 切到正交俯视。`F` 重构图以显示完整装配，先选中元件或导线再按 `Z` 可以聚焦。`Esc` 退出接线、元件编辑或探针选点。正交视图拖动即平移，透视视图左键旋转、右键平移，两个视图都可用滚轮缩放。

```powershell
npm.cmd ci
npm.cmd run verify:project -- --example thermal examples/thermal/environment-acceptance.json thermal-report.json
```

验收可以读取工程自带工况，也可以为单个场景指定 `environment`。该场景报告记录输入曲线、局部传感器覆盖、实际电压和 GPIO。温度时间表以整数毫秒定位阶跃点，线性工况约每 1 ms 更新模拟输出，LM75B 根据名义转换时刻采样，转换延迟可在面板上观察。环境输入是指定的测试条件。模型范围包括传感器输出和固件响应，热扩散、热惯性、空气流动与器件自热暂未覆盖。设计参考 [Renode 环境与传感器](https://renode.readthedocs.io/en/latest/basic/sensors.html)、[Renode 时间戳输入](https://renode.readthedocs.io/en/latest/basic/resd.html)、[Wokwi 器件激励](https://docs.wokwi.com/wokwi-ci/automation-scenarios)和 [ngspice PWL 输入](https://ngspice.sourceforge.io/docs/ngspice-46-manual.pdf)。

## 联调示例

1. **按键控制 LED。** 运行仿真，点“按下按钮”，查看 D9 变为 HIGH，LED 支路显示约 9.1 mA，串口显示 LED ON。选中 GND2 到 C8 的跳线并拔线，重新运行及按键，D9 仍变为 HIGH，LED 支路为 0.0 mA。撤销后可恢复。
2. **温度报警器。** 切换案例并运行，以 25→32→29→26 °C 调温。LED 应依次为灭、亮、亮、灭。将 D9 → C4 的跳线起点改成 D6，再调到 32 °C，旧固件仍驱动 D9，LED 支路为零。将代码中的 LED_PIN 从 9 改成 6，点击“编译固件”再运行，此时 D6 为 HIGH，LED 重新亮起。
3. 编辑中的工程保存在 IndexedDB。“导出”包含器件孔位、接线、当前源码和固件。“打开”可恢复导出的项目。从本机工程列表可回到各个示例副本。

## I²C 温度记录器与工程验收

1. 从工程列表打开「I²C 温度记录器」。左侧显示 LM75B、24LC256 和两只 4.7 kΩ 上拉电阻，连线可逐根编辑。UNO 的 A4/A5 分别为 SDA/SCL，地址脚接地后芯片地址分别为 `0x48`、`0x50`。装配清单可导出 BOM、元件引脚编号、孔位与每根导线的两端。
2. 点击运行或先在固件区修改 `Wire` 程序再编译。串口 `TEMP_Q8` 与 `LOG_Q8` 的单位为 1/8 °C。选择 25.5 °C 时应得到 204。EEPROM 在一个写周期内对地址轮询返回 NACK，这是预期的忙状态。
3. 打开「I²C 总线」，查看 START、RESTART、地址、读写字节、ACK/NACK 和 STOP。开启「仅异常」可集中查看脱线和忙等原因。冻结显示可暂停运行，导出最近 4,096 项时序和诊断供复查。
4. 拔掉去 LM75B 的 SDA 跳线 `lm75-sda`（I2 → C15）并重新运行。EEPROM 仍接在总线上，但 `0x48` 无应答，串口报 LM75B 错误。撤销可恢复接线。

命令行使用与工作台相同的工程读取规则和 AVR 仿真。

```powershell
npm.cmd ci
npm.cmd run verify:project -- --example i2cLogger examples/i2cLogger/acceptance.json i2c-report.json
npm.cmd run verify:project -- .\uno-i2cLogger.json examples/i2cLogger/acceptance.json portable-report.json
```

第一个命令验收内置工程，第二个接受工作台导出的工程。报告记录工程、HEX 和场景摘要、输入时间表、改动的连线、断言、原始串口及总线事件。输出文件采用新建方式，保留既有报告。退出码 `0` 为通过，`1` 为判据失败，`2` 为场景、工程、仿真或输出错误。验收文件可指定温度、按钮、电位器和断线，断言可检查节点电压、GPIO、串口、I²C 地址应答，以及 EEPROM 原始字节。默认场景直接检查 EEPROM 内容，串口声明只能作为附加证据。

### I²C 模型边界与新增器件

- AVR8js 执行真实固件和 TWI 寄存器逻辑，START/STOP 和地址/数据按配置的 SCL 折算虚拟时间。SDA/SCL 用节点连通性、空闲电压和上拉资格判断。上拉以 100 pF 名义总线电容估算，按 100/400 kHz 模式的上升时间限值给出诊断。同址器件会同时应答，读取字节按开漏总线做位与。高频边沿、时钟拉伸、位操作模拟 I²C 和多主仲裁尚未覆盖，逻辑波形页记录 GPIO 边沿，总线页记录事务。[NXP UM10204](https://www.nxp.com/docs/en/user-guide/UM10204.pdf) · [AVR8js](https://github.com/wokwi/avr8js)
- 24LC256 覆盖 32 KiB 数据、地址绑带、两字节字地址、页内回卷、写保护、随机与连续读取、5 ms 写忙和 ACK 轮询。当前 EEPROM 仅在本次仿真实例内保存，重新开始仿真恢复至全 FF。掉电期间实际写入的不确定状态、耐久性与坏块没有建模。[Microchip 24LC256 数据手册入口](https://www.microchip.com/en-us/product/24LC256)
- LM75B 覆盖 11 位有符号温度、0.125 °C 分辨率、配置、关断和读写阈值寄存器。温度按 10 ms 初始转换、100 ms 名义周期更新。分辨率与芯片温度测量误差是不同指标。OS 告警引脚、电气公差与热响应尚未覆盖，场景所示为 SO8 转 DIP 的接线示意。[NXP LM75B](https://www.nxp.com/docs/en/data-sheet/LM75B.pdf)
- 新增基于字节协议的器件时，`src/parts.mjs` 声明封装孔距和引脚，`src/i2c-devices.mjs` 登记地址、供电范围、引脚索引与状态机，`src/i2c-bus.mjs` 复用电源、线网、时序和观测。驱动的 `begin/write/read/end/disconnect` 接口只接收字节与虚拟时间。器件行为与物理封装可分别测试，参考夹具同时应覆盖正确接线、断线、错地址和底层状态。工程 JSON 存储模型标识与参数，内置注册表负责执行行为。

## 复现开发与测试

- **npm.cmd ci** 安装锁定的开发依赖。
- **npm.cmd run firmware** 使用本地 AVR 工具重新编译三个例程并生成 HEX、带符号 ELF 和构建摘要。
- **npm.cmd test** 运行器件布局、AVR 固件及 STM32 ELF、探针解析和地址校验的回归。
- **npm.cmd run build** 从源码打包离线页面、Web Worker 和第三方许可。

## 硬件与模型来源

| 对象 | 采用的来源及用途 |
| --- | --- |
| UNO R3 | [Arduino 板卡文档](https://docs.arduino.cc/hardware/uno-rev3/)提供板框、孔位、排针和元件位置。由官方 UNO-TH_Rev3e.brd 经 scripts/extract-uno.py 提取。assets/uno-r3 记录来源、许可及摘要。 |
| MCU | [AVR8js 0.21.0](https://github.com/wokwi/avr8js)执行实际机器指令并提供 GPIO、定时器、UART 和 ADC。Arduino UNO 到 ATmega328P 的端口映射按 [Arduino AVR core 1.8.6](https://github.com/arduino/ArduinoCore-avr/blob/1.8.6/variants/standard/pins_arduino.h)。 |
| 通孔元件 | LED、轴向电阻、DO-35 二极管、陶瓷电容和电位器直接载入 [KiCad 8.0.0 三维模型](https://gitlab.com/kicad/libraries/kicad-packages3D/-/tree/8.0.0)。模型、校验值和许可文件位于 assets/kicad。 |
| 面包板与按钮 | 孔距、每组五孔和中槽隔离参照 [SparkFun 面包板说明](https://learn.sparkfun.com/tutorials/how-to-use-a-breadboard/)。该工作台使用 17×10 的通用迷你面包板。塑料壳和按钮外观为可辨识示意几何。 |
| LM35 | [TI LM35 数据手册](https://www.ti.com/product/LM35)提供端子顺序及 10 mV/°C 斜率。首版采用理想电压源和 AVR 量化，关注报警回差。外壳为 TO-92 示意几何。 |

### 当前仿真精度

- 电阻使用标称阻值，电位器以两段理想线性电阻表示。常开按钮闭合电阻采用 1 Ω 近似。数字输入按 ATmega328P 的 0.3 / 0.6 × VCC 给出低、高或 X，内部上拉采用 30 kΩ 名义值。浮空或阈值之间的状态在界面显示 X，AVR 数字输入和浮空 ADC 使用确定性的 0 回退以便复现，不能解释为真实读数。[Microchip ATmega328P 数据手册](https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-7810-Automotive-Microcontrollers-ATmega328P_Datasheet.pdf) · [Bourns 3296 数据手册](https://www.bourns.com/docs/Product-Datasheets/3296.pdf)
- 红、绿 LED 近似用 2.0 V 正向压降，1N4148 使用 0.7 V 工程近似。导通段取 1 Ω 的线性斜率，截止段的数值稳定项不计入实测读数。模型不包含温度变化、漏电、反向击穿和恢复特性。[Kingbright WP7113ID](https://www.kingbrightusa.com/images/catalog/SPEC/WP7113ID.pdf) · [Kingbright WP7113GD](https://www.kingbrightusa.com/images/catalog/SPEC/WP7113GD.pdf) · [Nexperia 1N4148](https://www.nexperia.com/product/1N4148)
- 电容初始为 0 V，暂态使用后向欧拉法，步长上限 50 µs。测量快照与显示的 AVR 时刻对齐。电源和 GPIO 输出采用理想驱动，输出争用报告涉及的引脚，超过 20 mA 的估算电流单独提示。[ngspice 参考手册](https://ngspice.sourceforge.io/docs/ngspice-manual.pdf)
- 当前适合板级拓扑、阻性网络、RC、固件 GPIO、串口与 ADC 联调。精度验证针对已覆盖的模型。SPICE 全模型、板载非理想电源、寄生参数、硬件额定值和 STM32 的虚拟外设仍按计划分阶段覆盖。

## 工程化示例与扩展检查

| 示例 | 复验命令（在 workbench 下） |
| --- | --- |
| Nano Classic 双通道模拟采样 | `node scripts/run-project.mjs --example nanoDivider examples/nano-divider/acceptance.json` |
| UNO I²C 采温与双 SPI 存储 | `node scripts/run-project.mjs --example dualBusLogger examples/dual-bus-logger/acceptance.json` |
| F407 中断、传感器和双 OLED | `node scripts/run-project.mjs --example f407Mixed @project` |
| F407 按键电流和故障隔离回归 | PowerShell 执行 `$env:WORKBENCH_TEST_RENODE='1'`，再执行 `node --test tests/f407-acceptance.test.mjs` |

F407 单工况可随工程保存为版本 1 的 `testPlan`，浏览器会运行该计划。多工况使用 CLI 的 `@project`。导出作业带实际运行的计划时，`@replay` 会使用归档计划并核对固件摘要及板卡、器件模型版本。CLI 退出码 0 表示通过，1 表示失败或未验收，2 表示执行中止或输入错误，验收结果见 JSON 的 `verification`。

扩展现有执行器时，可参考 `src/model-packs/nano-classic.mjs` 的板号、锚点、ADC 专用端点、默认探针、板形及能力清单，并在 `src/boards.mjs` 注册。可复用的电阻型器件参考 `src/model-packs/resistive-sensors.mjs`，声明引脚、封装、接口、参数、适用区间和电阻函数，再在 `src/parts.mjs` 注册。执行 `npm.cmd run check:models` 检查包引用并导出板卡能力和可装配型号，再用 `npm.cmd test` 验证运行。新增外设协议仍需补运行时适配和真实固件用例。

本机已有 Arduino CLI 时，`npm.cmd run firmware -- nanoDivider dualBusLogger` 可重编 AVR 示例。使用已配置的 Arm GCC、Renode 和项目自带的 FreeRTOS 目录复验 F407，`build-f407.ps1` 同时构建按键、环境记录和混合 ELF。
