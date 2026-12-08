import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

export interface WeeklyRule {
  day: number; // 0 = domingo, 6 = sábado
  start: string;
  end: string;
}

const startTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const endTime = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;

export function normalizeWeeklyRules(value: unknown, hourly: boolean): WeeklyRule[] {
  if (!Array.isArray(value) || value.length > 56) {
    throw new BadRequestException('Ingresa hasta 56 tramos semanales válidos');
  }
  const sorted: WeeklyRule[] = value.map(rule => {
    if (!rule || !Number.isInteger(rule.day) || rule.day < 0 || rule.day > 6 ||
        typeof rule.start !== 'string' || typeof rule.end !== 'string' ||
        !startTime.test(rule.start) || !endTime.test(rule.end) || rule.start >= rule.end) {
      throw new BadRequestException('Cada tramo requiere un día y horas de inicio y término válidas');
    }
    if (hourly && (!rule.start.endsWith(':00') || !rule.end.endsWith(':00'))) {
      throw new BadRequestException('Para arriendo por hora, utiliza únicamente horas completas');
    }
    if (!hourly && (rule.start !== '00:00' || rule.end !== '24:00')) {
      throw new BadRequestException('Para esta modalidad, selecciona días completos');
    }
    return { day: rule.day, start: rule.start, end: rule.end };
  }).sort((a,b) => a.day-b.day || a.start.localeCompare(b.start));
  const normalized: WeeklyRule[] = [];
  for (const rule of sorted) {
    const last = normalized[normalized.length-1];
    if (last?.day === rule.day && rule.start < last.end) {
      throw new BadRequestException('Los tramos de un mismo día no pueden superponerse');
    }
    if (last?.day === rule.day && rule.start === last.end) last.end = rule.end;
    else normalized.push(rule);
  }
  return normalized;
}

export async function getWeeklyRules(manager: EntityManager, spaceId: string): Promise<WeeklyRule[]> {
  return manager.query(
    `SELECT dia_semana AS day, substring(hora_inicio::text,1,5) AS start,
       substring(hora_fin::text,1,5) AS end FROM disponibilidad_habitual
       WHERE espacio_id=$1 ORDER BY dia_semana,hora_inicio`, [spaceId],
  );
}

// Compara intervalos semiabiertos [inicio, fin) en la zona civil de Chile.
// Una programación vacía conserva el comportamiento de espacios anteriores.
// Un período superior a ocho días locales necesariamente requiere 7 días completos.
export async function isHabituallyAvailable(manager: EntityManager, spaceId: string, start: Date, end: Date): Promise<boolean> {
  const [row] = await manager.query(
    `WITH rules AS (
       SELECT dia_semana,hora_inicio,hora_fin FROM disponibilidad_habitual WHERE espacio_id=$1
     ), bounds AS (
       SELECT ($2::timestamptz AT TIME ZONE 'America/Santiago')::date AS first_day,
              ($3::timestamptz AT TIME ZONE 'America/Santiago')::date AS last_day
     )
     SELECT CASE
       WHEN NOT EXISTS (SELECT 1 FROM rules) THEN TRUE
       WHEN last_day-first_day>8 THEN
         (SELECT COUNT(DISTINCT dia_semana)=7 FROM rules WHERE hora_inicio='00:00' AND hora_fin='24:00')
       ELSE COALESCE((
         SELECT range_agg(tstzrange(a,b,'[)')) @> tstzrange($2::timestamptz,$3::timestamptz,'[)')
         FROM (
           SELECT (d.day::date+r.hora_inicio) AT TIME ZONE 'America/Santiago' AS a,
                  (d.day::date+r.hora_fin) AT TIME ZONE 'America/Santiago' AS b
           FROM generate_series(first_day::timestamp,last_day::timestamp,interval '1 day') AS d(day)
           JOIN rules r ON r.dia_semana=EXTRACT(DOW FROM d.day)
         ) AS periods WHERE b>a
       ),FALSE)
     END AS available FROM bounds`, [spaceId,start,end],
  );
  return row.available === true;
}

export async function assertHabitualAvailability(manager: EntityManager, spaceId: string, start: Date, end: Date) {
  if (!(await isHabituallyAvailable(manager,spaceId,start,end))) {
    throw new BadRequestException('El período solicitado no está completamente cubierto por el horario habitual del espacio');
  }
}
