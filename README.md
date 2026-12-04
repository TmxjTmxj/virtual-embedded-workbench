# 嵌入式开发工作台

**在同一个工程里完成板卡选型、三维装配、接线、固件运行和结果验证。**

面向 Windows 本地嵌入式开发。可以从空白空间搭建自己的装置，也可以运行自带示例，观察从程序输入到电路和机构输出的完整链路。

[快速开始](#快速开始) · [功能图览](#功能图览) · [CAT 电子狗](#cat-电子狗从指令到动作) · [板卡与仿真范围](#板卡与仿真范围) · [开发和验证](#开发和验证)

![工作台实拍拼图。UNO 的三维装配与原理图分屏，右侧展示 CAT 自由装配联调。](docs/media/workbench-overview.webp)

## 快速开始

**环境** Windows、Node.js 22+。安装好 Node.js 后，在仓库根目录运行下面的命令。

```powershell
cd workbench
npm.cmd ci
npm.cmd run build
npm.cmd start
```

打开终端显示的地址，默认是 `http://127.0.0.1:4173`。在「文件」菜单里可以直接打开示例，也可以创建空白工程。浏览器按本机地址保存工作，移动到另一台机器前可导出工程 JSON。

| 想先看到什么 | 从哪里开始 | 观察什么 |
| --- | --- | --- |
| 用固件驱动一个可见器件 | 「脉宽控制 · RC 舵机」 | 舵机动作与数字波形 |
| 读传感器并检查总线 | 「I²C 温度记录器」 | 温度工况、I²C 事务和串口读数 |
| 验证 STM32 的外部电路 | 「F407 · 按键中断与双 OLED」 | 中断响应、I²C 地址和显示输出 |
| 把机械动作接回电子系统 | 新建「CAT 电子狗载板」工程 | 串口注入、五路 PWM、铰链和 OLED |

AVR、Pico 的虚拟执行可在本机离线运行。STM32 虚拟执行需要 Renode，重新编译相应的固件需要板卡工具链。[环境配置与示例说明](workbench/README.md)

## 功能图览

### 选板、配件与导入

板卡库按板型、MCU、接口或电压搜索，封装、排针和已建模的外设在选择时可见。器件库支持按接口和兼容性筛选。已有设计可以从 KiCad PCB 映射焊盘，也可以导入板包、器件包和 STEP、STL、OBJ 模型。

| 板卡库与能力 | STM32 实体排针与引脚 |
| --- | --- |
| [![板卡库中展示 Pico 和其他板卡，右侧显示控制器和仿真覆盖。](docs/media/board-library.webp)](docs/media/board-library.webp) | [![F407 的排针和 MCU 引脚视图。](docs/media/stm32-pinout.webp)](docs/media/stm32-pinout.webp) |

### 从零件装配到连通电路

- **三维装配** 在空间中摆放、移动和旋转主板及部件。用重合、距离、平行、同心约束位置，用铰链或滑动副定义运动。
- **配合检查** 可拾取平面或圆柱面，预览位置并查看剩余自由度。有冲突时可以回到原装配，调整、停用或恢复配合。
- **电气接线** 3D、原理图和引脚视图共享同一套端点和网表。端子可以形成共享电源或接地，线端随零件位姿更新。

[![UNO 三维装配与原理图左右分屏，用同一项目查看连接。](docs/media/wiring-split.webp)](docs/media/wiring-split.webp)

### 从固件运行到测量证据

固件编辑器包含行号、语法着色和构建诊断。可编辑或载入固件，在支持的板卡上运行，并用数字波形、串口、I²C、SPI、环境激励和节点探针交叉验证。作业记录可回看、比较和定位断言，工程数据可导出为网表、装配包或操作回放。

| 固件工作区 | 运行中的逻辑分析仪 |
| --- | --- |
| [![UNO 固件编辑器里带语法高亮的 C++ 源码。](docs/media/firmware.webp)](docs/media/firmware.webp) | [![RC 舵机示例运行时，逻辑分析仪捕捉数字脉冲。](docs/media/signal-trace.webp)](docs/media/signal-trace.webp) |

| 温度工况与测量 | 作业结果和波形 |
| --- | --- |
| [![运行温度工况后，时间表与传感器实测曲线同屏显示。](docs/media/temperature-profile.webp)](docs/media/temperature-profile.webp) | [![作业管理器中的归档结果、数字脉冲和测量游标。](docs/media/job-evidence.webp)](docs/media/job-evidence.webp) |

```mermaid
flowchart LR
    A["选板卡和器件<br/>导入 3D 模型"] --> B["零件定位与配合"]
    B --> C["端点接线<br/>同步 3D 和原理图"]
    C --> D["编译或载入固件"]
    D --> E["运行或单步<br/>注入环境和串口输入"]
    E --> F["观察动作与电气输出<br/>记录、比较、回放"]
    F -. "按测量结果修订" .-> B
```

## CAT 电子狗从指令到动作

CAT 载板把机械结构、电路和实际 STM32 固件放在一个案例里。从串口发送站立、坐下或摇尾指令，可以同时看到铰链运动、定时器 PWM 脉宽、SH1106 OLED 写入和灯光状态。四腿和尾部对应 `PA0`、`PA1`、`PA2`、`PA3`、`PA6` 五路舵机信号。

![CAT 自由装配实录。左侧关节随固件输出运动，右侧实时观测 OLED 和串口。](docs/media/cat-live.gif)

| 观察点 | 工作台里可以核对 |
| --- | --- |
| 串口 | USART1／USART3 通道、输入字节和接线状态 |
| 机构 | 模型姿态、五路 PWM 脉宽和受驱动的铰链 |
| 外设 | OLED 帧、灯光占空比 |
| 过程 | 暂停、单步、操作回放与验收记录 |

本仓库包含 CAT 载板接口适配、仿真和本机构建工具。原作者的 STEP 外壳和固件从原项目获取，再按文档接入。上述演示核对的是虚拟关节和电气输出，实体接触、载荷和实际烧录需要另行验证。[CAT 接入和实物资料](workbench/README.md#cat-电子狗开发目标) · [Sngels_wyh 的原项目](https://oshwhub.com/sngelswyh/stm32-smart-desktop-pet)

## 板卡与仿真范围

| 系列 | 已有代表板卡 | 可用于 |
| --- | --- | --- |
| AVR | UNO R3、Nano Classic、Mega 2560 Rev3、Pro Mini 3.3 V／5 V、Duemilanove | GPIO、ADC、PWM，及 I²C／SPI 示例和电路联调 |
| STM32 | F407G-DISC1、NUCLEO-F401RE、F103C8T6 Blue Pill、CAT 载板 | Renode 固件执行。按板卡观察 GPIO、中断、串口或专项 PWM／OLED |
| RP2040 | Raspberry Pi Pico | 单核裸机 ELF，GPIO、UART0、已验证的 ADC 和事务级 I²C 示例 |

板卡与器件的具体引脚和外设覆盖以板卡能力面板及工作台手册为准。三维配合基于网格，闭环机构求解和实体干涉分析仍待实现。[板卡与仿真精度](workbench/README.md#当前仿真精度)

## 开发和验证

下列命令可在 `workbench` 目录运行。

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run check:models
```

| 目录 | 内容 |
| --- | --- |
| [`workbench/src`](workbench/src) | 工作台界面、三维场景、机械配合、电路与仿真模型 |
| [`workbench/scripts`](workbench/scripts) | 本地服务、编译、原生工具链和验证脚本 |
| [`workbench/examples`](workbench/examples) | 样例工装、板包和器件包 |
| [`workbench/tests`](workbench/tests) | 装配、网表、固件、仿真与项目保存的回归用例 |

默认测试可在干净副本中运行。Arduino、Arm GCC、Renode、CAT 专项按手册安装工具并启用相应开关。[完整手册和工具链测试](workbench/README.md#复现开发与测试)

## 第三方来源

- Arduino UNO R3 的 CAD 派生数据保留来源、改动说明和许可。[Arduino UNO R3 来源](workbench/assets/uno-r3/SOURCE.md)
- KiCad 3D 模型保留原授权。[KiCad Libraries License](workbench/assets/kicad/LICENSE.md)
- 第三方固件示例的许可保存在对应目录。前端依赖版本锁定于 `workbench/package-lock.json`，构建时收集依赖许可文本。
