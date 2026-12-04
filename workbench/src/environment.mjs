export const minTemperature = -55;
export const maxTemperature = 125;
export const maxProfilePoints = 200;
export const maxProfileMs = 3_600_000;

export const validTemperature = value => Number.isFinite(value) && value >= minTemperature && value <= maxTemperature;
export const isTemperatureSensor = part => ['lm35','lm75b','bme280','ntc10k'].includes(part.kind);

export function normalizeEnvironment(value, parts) {
  if (value === undefined) return { temperature:25, mode:'manual', points:[], overrides:{} };
  if (!value || !validTemperature(value.temperature) || !['manual','step','linear'].includes(value.mode) ||
      !Array.isArray(value.points) || value.points.length > maxProfilePoints ||
      !value.overrides || Object.getPrototypeOf(value.overrides) !== Object.prototype) {
    throw new Error('环境设置无效。请检查温度、曲线模式与传感器。');
  }
  const points = value.points.map((point, index) => {
    if (!point || !Number.isInteger(point.ms) || point.ms < 0 || point.ms > maxProfileMs ||
        (index === 0 ? point.ms !== 0 : point.ms <= value.points[index - 1].ms) || !validTemperature(point.temperature)) {
      throw new Error('第 '+(index+1)+' 个工况点无效。时间从 0 ms 开始并严格递增，温度范围为 −55 至 125 °C。');
    }
    return { ms:point.ms, temperature:point.temperature };
  });
  if (value.mode !== 'manual' && !points.length) throw new Error('启用曲线前请添加 0 ms 的工况点。');
  const overrides = Object.fromEntries(Object.entries(value.overrides).map(([id, temperature]) => {
    if (!validTemperature(temperature) || !parts.some(part => part.id === id && isTemperatureSensor(part))) {
      throw new Error('传感器 '+id+' 的独立温度输入无效。');
    }
    return [id, temperature];
  }));
  return { temperature:value.temperature, mode:value.mode, points, overrides };
}

export function ambientAt(environment, ms) {
  if (environment.mode === 'manual') return environment.temperature;
  const points = environment.points;
  let lo = 0;
  let hi = points.length;
  while (hi - lo > 1) {
    const middle = Math.floor((lo + hi) / 2);
    if (points[middle].ms <= ms) lo = middle;
    else hi = middle;
  }
  const left = points[lo];
  const right = points[hi];
  if (environment.mode === 'step' || !right) return left.temperature;
  const weight = (Math.max(ms, left.ms) - left.ms) / (right.ms - left.ms);
  return left.temperature + weight * (right.temperature - left.temperature);
}

export function parseProfileCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(line => line.trim());
  if (/^\s*time_ms\s*,\s*temperature_c\s*$/i.test(lines[0] ?? '')) lines.shift();
  if (!lines.length || lines.length > maxProfilePoints) throw new Error('工况 CSV 应包含 1 至 200 个数据点。');
  const points = lines.map((line, index) => {
    const values = line.split(',').map(value => value.trim());
    if (values.length !== 2 || !values.every(value => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value))) {
      throw new Error('CSV 第 '+(index+1)+' 个数据点应包含时间 ms 与温度 °C。');
    }
    return {ms:Number(values[0]), temperature:Number(values[1])};
  });
  return normalizeEnvironment({temperature:25,mode:'linear',points,overrides:{}},[]).points;
}

export function profileCsv(points) {
  return ['time_ms,temperature_c',...points.map(point => point.ms+','+point.temperature)].join('\r\n')+'\r\n';
}

