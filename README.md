# 嵌入式开发工作台

在一个 Windows 本地工程里完成板卡选择、三维装配、接线、固件执行与输入输出验证。

| 能力 | 工作台支持 |
| --- | --- |
| 硬件建模 | AVR、STM32、RP2040 板卡，电子器件库，自定义板卡与模型导入 |
| 三维装配 | STEP、STL、OBJ，三轴变换，标准配合、铰链和滑动副 |
| 电路与固件 | 3D 与原理图共享网表，内置示例，本机编译与虚拟运行 |
| 联调与测量 | 串口注入、PWM、OLED、仿真单步、归档结果与操作回放 |

## 本地运行

使用 Windows 和 Node.js 22+。在仓库根目录执行以下命令，然后打开终端中显示的本机地址。

```powershell
cd workbench
npm.cmd ci
npm.cmd run build
npm.cmd start
```

从「文件」打开示例或新建空白自由工程。STM32 联调依赖本机 Renode 和 Arm 工具链，安装方式、各板卡支持范围及测试命令见[工作台手册](workbench/README.md)。

## CAT 电子狗案例

CAT 展示工程把板卡、舵机、关节和电路连接到实际 STM32 固件。串口指令经虚拟 UART 进入固件，工作台采集五路 PWM、OLED 和灯光输出。这里验证的是虚拟机构与电气行为。

原始项目来自 [Sngels_wyh / 立创开源硬件平台](https://oshwhub.com/sngelswyh/stm32-smart-desktop-pet)。本仓库保留平台中的载板接口适配、仿真和构建工具。外壳 STEP、派生网格和 CAT 固件请从原项目获取，在自己机器上按[接入说明](workbench/README.md#cat-电子狗开发目标)配置。

## 第三方来源

- Arduino UNO R3 的公开 CAD 派生数据及修改说明见 [Arduino UNO R3 来源](workbench/assets/uno-r3/SOURCE.md)。
- KiCad 3D 模型及许可见 [KiCad Libraries License](workbench/assets/kicad/LICENSE.md)。
- 第三方固件示例的许可保存在各自目录中。前端依赖版本锁定于 `workbench/package-lock.json`，构建时复制依赖的许可文本。