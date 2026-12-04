export const catBoardId='custom:cat-deskpet-v11';

export const catJoints=[
  {pin:'PA0',label:'左前腿',timer:2,channel:1,direction:1},
  {pin:'PA1',label:'右前腿',timer:2,channel:2,direction:-1},
  {pin:'PA2',label:'左后腿',timer:2,channel:3,direction:1},
  {pin:'PA3',label:'右后腿',timer:2,channel:4,direction:-1},
  {pin:'PA6',label:'尾巴',timer:3,channel:1,direction:1},
];

export const catPorts={
  voice:{label:'语音模块 USART1',peripheral:'usart1',rx:'PA10',tx:'PA9',kind:'catVoice',voltage:5},
  radio:{label:'蓝牙模块 USART3',peripheral:'usart3',rx:'PB11',tx:'PB10',kind:'catRadio',voltage:3.3},
};

export const catCommands=[
  [0x29,'放松趴下'],[0x30,'坐下'],[0x31,'站立'],[0x32,'伏低'],[0x33,'前进'],[0x34,'后退'],
  [0x35,'左转'],[0x36,'右转'],[0x37,'摇摆'],[0x38,'调节移动速度'],[0x39,'调节摇摆速度'],[0x40,'摇尾巴'],
  [0x41,'前跳'],[0x42,'后跳'],[0x43,'打招呼'],[0x44,'开灯'],[0x45,'关灯'],
  [0x46,'开启呼吸灯'],[0x47,'关闭呼吸灯'],[0x48,'伸懒腰'],[0x49,'拉伸后腿'],
];
