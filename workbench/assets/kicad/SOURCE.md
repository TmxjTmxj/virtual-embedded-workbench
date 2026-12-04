# KiCad 通孔元件模型

- [LED_D5.0mm.wrl](https://gitlab.com/kicad/libraries/kicad-packages3D/-/blob/8.0.0/LED_THT.3dshapes/LED_D5.0mm.wrl)，SHA-256 1d7aec1ec3d417cbaef9ac7db81d4fd6949590347cbedf4cdaF09d101ae02f9e。
- [R_Axial_DIN0207_L6.3mm_D2.5mm_P7.62mm_Horizontal.wrl](https://gitlab.com/kicad/libraries/kicad-packages3D/-/blob/8.0.0/Resistor_THT.3dshapes/R_Axial_DIN0207_L6.3mm_D2.5mm_P7.62mm_Horizontal.wrl)，本地文件名缩写为 R_Axial_DIN0207.wrl，SHA-256 1c2bf3f4c3159d558a91f2b539eec05de80d28c5350b74b08284e7b15e18f82a。

模型字节保持原样。场景中按 2.54 mm/单位缩放并转换坐标轴。LED 以 1 脚（阴极）落在 B8、2 脚（阳极）落在 B7，与 [KiCad 封装](https://raw.githubusercontent.com/KiCad/kicad-footprints/master/LED_THT.pretty/LED_D5.0mm.kicad_mod) 和 [Device LED 符号](https://raw.githubusercontent.com/KiCad/kicad-symbols/master/Device.lib) 一致。作者为 KiCad 库贡献者，许可见 LICENSE.md 和 [KiCad 库许可说明](https://www.kicad.org/libraries/license/)。

## 扩充的模型（同一上游 8.0.0 标签及许可）

| 本地文件 | KiCad 上游模型 | SHA-256 |
| --- | --- | --- |
| Potentiometer_Bourns_3296W.wrl | Potentiometer_THT.3dshapes/Potentiometer_Bourns_3296W_Vertical.wrl | 3A1DC3320F4D7ABC9A763B22840B0C82A3BF43D307B6E6EFDC367F4F80404C7A |
| D_DO-35_P7.62.wrl | Diode_THT.3dshapes/D_DO-35_SOD27_P7.62mm_Horizontal.wrl | C599CCC6269E58E1183E59074BF5BC62153447BD4DF9273A839571EA5FC89ED8 |
| C_Disc_P2.50.wrl | Capacitor_THT.3dshapes/C_Disc_D5.0mm_W2.5mm_P2.50mm.wrl | CBDE758F0A1B701855E5B546E1BF9E214FD5DD15E541B0F7A31D4E14BBB071A1 |

场景实例将陶瓷电容沿引脚轴缩放至 2.54 mm 面包板间距，红绿 LED 复用相同封装网格和各自的材质。下载的 WRL 文件保持原样。

24LC256 使用 KiCad 8.0.0 的 `Package_DIP.3dshapes/DIP-8_W7.62mm.wrl`，SHA-256 为 `EEBD3FF6052EF2DB634E6A5DE6812310666C08B90E0356887759648A3CC93A13`。两排安装孔相隔 7.62 mm。LM75B 显示的是按其 SO8 引脚编号转接至相同排距的示意板。
