import {createHash} from 'node:crypto';
import {appendFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {topology} from '../src/circuit.mjs';
import {catJoints,catPorts} from '../src/cat-profile.mjs';
import {catPad,nativeCatSupply} from '../src/cat-carrier.mjs';

const timer2=0x40000000,timer3=0x40000400;
const timers=[timer2,timer3];
const control=[0,0x20,0x28,0x2c];
const registers=[...timers.flatMap(base=>control.map(offset=>base+offset)),
  ...catJoints.map(({timer,channel})=>timers[timer-2]+0x30+channel*4),
  0x4001380c,0x4000480c,timer3+0x3c,timer3+0x40];
const collect='python "b=monitor.Machine[\'sysbus\']; print \'WB_CAT_PWM \' + '+
  '\' \'.join(\'%x\' % b.ReadDoubleWord(a) for a in ['+registers.join(',')+'])"';
const displayRead='sysbus.catOled Sample';

export function catLiveModel(project,board) {
  const node=topology(project.wires,false,project.scenario,project.parts,board);
  const supply=board.nativeCarrier?nativeCatSupply(node):null;
  if(supply&&!supply.powered)throw new Error(supply.battery?'SW1 已断开，CAT 主控未上电。':'请检查 BAT 电池插头和极性，CAT 主控未上电。');
  const links=(left,right)=>Object.hasOwn(board.anchors,right)&&node(left)===node(right);
  const voltage=terminal=>Object.entries(board.supplies).find(([pin])=>node(pin)===node(terminal))?.[1];
  const supplied=(part,volts)=>voltage(part.pins[0])===0&&voltage(part.pins[1])===volts;
  const displays=project.parts.filter(part=>part.kind==='sh1106');
  const connectedDisplays=displays.filter(part=>supplied(part,3.3)&&links(part.pins[2],'PB8')&&links(part.pins[3],'PB9'));
  const displayOnline=connectedDisplays.length===1;
  const audio=(kind,positive,negative)=>project.parts.some(part=>part.kind===kind&&
    links(part.pins[0],negative)&&links(part.pins[1],positive));
  const mic=board.nativeCarrier?audio('catMic',catPad('U8',9),catPad('U8',8)):true;
  const speaker=board.nativeCarrier?audio('catSpeaker',catPad('U8',18),catPad('U8',17)):true;
  const duplex=board.nativeCarrier||board.breadboard.unmounted;
  const ports=Object.fromEntries(Object.entries(catPorts).map(([id,port])=>[id,
    project.parts.some(part=>part.kind===port.kind&&supplied(part,port.voltage)&&links(part.pins[2],port.rx)&&
      (!duplex||links(part.pins[3],port.tx)))]));
  if(!mic)ports.voice=false;
  const commandFailure={radio:board.nativeCarrier?'检查 H11 的供电和交叉串口接线':'检查蓝牙模块供电及 PB10/PB11 交叉接线',
    voice:board.nativeCarrier?(mic?'U8.14/B0、U8.15/B1 未接 USART1。检查旧载板转接。':'MIC 未接入 SU-03T1。'):
      '模块供电或 TX 接线断开'};
  const servos=project.parts.filter(part=>part.kind==='rcServo').map(part=>({
    id:part.id,powered:supplied(part,5),joint:catJoints.findIndex(joint=>links(part.pins[2],joint.pin)),
  }));
  let ready={};
  let priorTransfers=0;

  return {
    prefix:['include $ORIGIN/WorkbenchSh1106.cs','include $ORIGIN/WorkbenchUartTap.cs'],
    setup:['logLevel 3 dma1','sysbus.catOled Connected '+displayOnline],
    scans:[collect,displayRead,'sysbus.catUart Drain'],
    async stage(root) {
      await copyFile(new URL('./WorkbenchSh1106.cs',import.meta.url),join(root,'WorkbenchSh1106.cs'));
      await copyFile(new URL('./WorkbenchUartTap.cs',import.meta.url),join(root,'WorkbenchUartTap.cs'));
      await appendFile(join(root,'platform.repl'),'\ncatOled: Displays.WorkbenchSh1106 @ sysbus 0x50000000\n\n'+
        'gpioPortB:\n    8 -> catOled@0\n    9 -> catOled@1\n\n'+
        'catUart: UART.WorkbenchUartTap @ sysbus 0x50000010\n    voicePort: usart1\n    radioPort: usart3\n');
    },
    inject(request) {
      if(!request)return {commands:[]};
      if(!Object.hasOwn(catPorts,request.port)||!Number.isInteger(request.byte)||request.byte<0||request.byte>255) {
        throw new Error('CAT 串口激励需要已装配的语音或蓝牙通道和一个字节。');
      }
      const accepted=Boolean(ports[request.port]&&ready[request.port]);
      const reason=accepted?null:ports[request.port]?'固件串口尚未就绪':commandFailure[request.port];
      return {commands:accepted?['sysbus.'+catPorts[request.port].peripheral+' WriteChar '+request.byte]:[],
        event:{type:'cat-command',port:request.port,byte:request.byte,accepted,reason}};
    },
    read(result,ms) {
      const state=result.match(/^WB_CAT_PWM ([\da-f ]+)$/im)?.[1].split(' ').map(word=>parseInt(word,16));
      const display=result.match(/^([01]):(\d+):([A-Za-z\d+/=]+)$/m);
      const tx=result.match(/^WB_CAT_TX:([A-Za-z\d+/=]*):([A-Za-z\d+/=]*):(\d+)$/m);
      if(state?.length!==registers.length||!display||!tx)throw new Error('CAT 未返回 OLED、串口或定时器采样。\n'+result.slice(-600));
      ready=Object.fromEntries(Object.keys(catPorts).map((id,index)=>[id,(state[13+index]&0x2024)===0x2024]));
      const commands=catJoints.map((joint,index)=>{
        const i=(joint.timer-2)*4;
        const tickUs=(state[i+2]+1)*1e6/board.renode.timerHz;
        const periodUs=(state[i+3]+1)*tickUs;
        const pulseUs=state[8+index]*tickUs;
        const tracking=Boolean(state[i]&1)&&Boolean(state[i+1]&(1<<((joint.channel-1)*4)))&&
          periodUs>=15_000&&periodUs<=30_000&&pulseUs>=500&&pulseUs<=2500;
        return {pin:joint.pin,tracking,pulseUs,periodUs,commandPercent:(pulseUs-500)/20};
      });
      const actuators=servos.map(({id,powered,joint})=>{
        const channel=commands[joint];
        const status=!powered?'no-power':channel?.tracking?'tracking':'no-valid-signal';
        return {id,powered,status,...(status==='tracking'?channel:{})};
      });
      const pixels=Buffer.from(display[3],'base64');
      if(pixels.length!==1024)throw new Error('CAT 显存输出尺寸不匹配。');
      const transfers=Number(display[2]);
      const transferDelta=transfers-priorTransfers;
      priorTransfers=transfers;
      const digest=createHash('sha256').update(pixels).digest('hex');
      const leds=['PB0','PB1'].map((pin,index)=>{
        const enabled=Boolean(state[4]&1)&&Boolean(state[5]&(1<<((index+2)*4)));
        const duty=enabled?Math.min(100,state[15+index]*100/(state[7]+1)):0;
        return {pin,duty};
      });
      return {
        actuators,cat:{ports:Object.fromEntries(Object.keys(catPorts).map(id=>[id,{connected:ports[id],ready:ready[id]}])),
          oledConnected:displayOnline,transfers,leds,uartTx:{
            voice:[...Buffer.from(tx[1],'base64')],radio:[...Buffer.from(tx[2],'base64')],dropped:Number(tx[3]),
          },...(supply?{supply,mic,speaker}:{})},
        displays:displays.map(part=>{
          const enabled=displayOnline&&part===connectedDisplays[0]&&display[1]==='1';
          return {id:part.id,width:128,height:64,enabled,powered:supplied(part,3.3),
            digest:enabled?digest:'off',pixels:enabled?[...pixels]:Array(1024).fill(0)};
        }),
        i2c:transferDelta>0?[{ms,address:0x3c,devices:['SH1106'],instance:'软件 I²C',count:transferDelta,
          type:'WRITE',earliest:Math.max(0,ms-20),status:'observed'}]:[],
      };
    },
  };
}
