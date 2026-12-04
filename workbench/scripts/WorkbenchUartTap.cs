using System;
using System.Collections.Generic;
using Antmicro.Renode.Peripherals.Bus;

namespace Antmicro.Renode.Peripherals.UART
{
    public sealed class WorkbenchUartTap : IDoubleWordPeripheral, IKnownSize
    {
        private readonly List<byte> voice = new List<byte>();
        private readonly List<byte> radio = new List<byte>();
        private readonly object sync = new object();
        private int dropped;

        public WorkbenchUartTap(IUART voicePort, IUART radioPort)
        {
            voicePort.CharReceived += value => Record(voice, value);
            radioPort.CharReceived += value => Record(radio, value);
        }

        public long Size => 4;
        public uint ReadDoubleWord(long offset) => 0;
        public void WriteDoubleWord(long offset, uint value) { }

        private void Record(List<byte> buffer, byte value)
        {
            lock(sync)
            {
                if(buffer.Count < 128) buffer.Add(value);
                else if(dropped < Int32.MaxValue) dropped++;
            }
        }

        public string Drain()
        {
            lock(sync)
            {
                var value = "WB_CAT_TX:" + Convert.ToBase64String(voice.ToArray()) + ":" +
                    Convert.ToBase64String(radio.ToArray()) + ":" + dropped;
                Reset();
                return value;
            }
        }

        public void Reset()
        {
            lock(sync)
            {
                voice.Clear();
                radio.Clear();
                dropped = 0;
            }
        }
    }
}
