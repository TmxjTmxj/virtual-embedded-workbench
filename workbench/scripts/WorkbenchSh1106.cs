using System;
using Antmicro.Renode.Core;
using Antmicro.Renode.Peripherals.Bus;

namespace Antmicro.Renode.Peripherals.Displays
{
    public sealed class WorkbenchSh1106 : IGPIOReceiver, IDoubleWordPeripheral, IKnownSize
    {
        public long Size => 4;

        public bool Connected { get; set; }

        public string Sample()
        {
            var visible = new byte[128 * 8];
            if(Connected && displayOn)
            {
                for(var row = 0; row < 8; row++)
                {
                    Array.Copy(ram, row * 132 + 2, visible, row * 128, 128);
                }
            }
            return (Connected && displayOn ? "1" : "0") + ":" + transfers + ":" + Convert.ToBase64String(visible);
        }

        public void Reset()
        {
            Array.Clear(ram, 0, ram.Length);
            scl = sda = true;
            displayOn = active = selected = data = skipParameter = false;
            transfers = page = column = byteNumber = phase = incoming = 0;
        }

        // The CAT firmware sends write-only frames and discards the ACK clock.
        public void OnGPIO(int pin, bool level)
        {
            if(pin == 1)
            {
                if(Connected && scl && sda != level)
                {
                    active = !level;
                    selected = data = false;
                    byteNumber = phase = incoming = 0;
                }
                sda = level;
                return;
            }
            if(pin != 0) return;
            if(Connected && active && !scl && level)
            {
                if(phase < 8)
                {
                    incoming = (incoming << 1) | (sda ? 1 : 0);
                }
                else
                {
                    Receive(incoming);
                    incoming = 0;
                }
                phase = (phase + 1) % 9;
            }
            scl = level;
        }

        public uint ReadDoubleWord(long offset) => 0;
        public void WriteDoubleWord(long offset, uint value) { }

        private void Receive(int value)
        {
            var index = byteNumber++;
            if(index == 0)
            {
                selected = value == 0x78;
                if(selected) transfers++;
                controlNext = true;
                return;
            }
            if(!selected) return;
            if(controlNext)
            {
                data = (value & 0x40) != 0;
                controlNext = false;
                singleByte = (value & 0x80) != 0;
                return;
            }
            if(data)
            {
                if(column < 132) ram[page * 132 + column] = (byte)value;
                column = (column + 1) % 132;
            }
            else if(skipParameter)
            {
                skipParameter = false;
            }
            else if((value & 0xF8) == 0xB0)
            {
                page = value & 7;
            }
            else if((value & 0xF0) == 0)
            {
                column = (column & 0xF0) | (value & 15);
            }
            else if((value & 0xF0) == 0x10)
            {
                column = (column & 15) | ((value & 15) << 4);
            }
            else if(value == 0xAE || value == 0xAF)
            {
                displayOn = value == 0xAF;
            }
            else
            {
                switch(value)
                {
                    case 0x20: case 0x81: case 0x8D: case 0xA8: case 0xAD:
                    case 0xD3: case 0xD5: case 0xD9: case 0xDA: case 0xDB:
                        skipParameter = true;
                        break;
                }
            }
            controlNext = singleByte;
        }

        private readonly byte[] ram = new byte[132 * 8];
        private bool scl = true, sda = true, active, selected, data, displayOn, skipParameter, controlNext, singleByte;
        private int page, column, byteNumber, phase, incoming, transfers;
    }
}
