// The expected light current is independent of the CPU pin and the UART formatter.
export function thermalAlarmSuite(outputPin) {
  const stages = [[25,0],[32,1],[29,1],[26,0]];
  return {version:1,cases:[{
    id:'alarm-hysteresis-four-stages',
    durationMs:4000,
    environment:{temperature:25,mode:'step',
      points:stages.map(([temperature],index)=>({ms:index*1000,temperature})),overrides:{}},
    checks:stages.flatMap(([temperature,alarm],index)=>{
      const atMs=index*1000+200;
      return [
        {type:'gpio',pin:outputPin,atMs,value:alarm},
        {type:'branchCurrent',partId:'led',atMs,unit:'mA',value:alarm?9.06:0,tolerance:alarm?.25:.001},
        {type:'serialTemperature',atMs:index*1000+950,value:temperature,tolerance:1},
      ];
    }),
  }]};
}
