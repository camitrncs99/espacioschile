// Ejecutar contra la BD de pruebas; la tabla temporal no modifica datos reales.
import { strict as assert } from 'assert';
import { AppDataSource } from '../database/data-source';
import { getWeeklyRules, isHabituallyAvailable, normalizeWeeklyRules } from './habitual-availability';

async function main() {
  await AppDataSource.initialize();
  const runner = AppDataSource.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    await runner.query('CREATE TEMP TABLE disponibilidad_habitual (espacio_id text,dia_semana smallint,hora_inicio time,hora_fin time) ON COMMIT DROP');
    const set = async (rules: ReturnType<typeof normalizeWeeklyRules>) => {
      await runner.query("DELETE FROM disponibilidad_habitual WHERE espacio_id='test'");
      for (const rule of rules) await runner.query("INSERT INTO disponibilidad_habitual VALUES ('test',$1,$2,$3)",[rule.day,rule.start,rule.end]);
    };
    const available = (start: string,end: string) => isHabituallyAvailable(runner.manager,'test',new Date(start),new Date(end));
    assert.equal(await available('2026-12-16T10:00:00-03:00','2026-12-16T13:00:00-03:00'),true);
    assert.throws(()=>normalizeWeeklyRules([{day:3,start:'09:30',end:'10:30'}],true));
    assert.throws(()=>normalizeWeeklyRules([{day:3,start:'09:00',end:'18:00'}],false));
    assert.throws(()=>normalizeWeeklyRules([{day:3,start:'09:00',end:'11:00'},{day:3,start:'10:00',end:'12:00'}],true));
    const rules = normalizeWeeklyRules([{day:3,start:'09:00',end:'11:00'},{day:3,start:'11:00',end:'13:00'},{day:3,start:'14:00',end:'18:00'}],true);
    assert.deepEqual(rules,[{day:3,start:'09:00',end:'13:00'},{day:3,start:'14:00',end:'18:00'}]);
    await set(rules);
    assert.deepEqual(await getWeeklyRules(runner.manager,'test'),rules);
    assert.equal(await available('2026-12-16T10:00:00-03:00','2026-12-16T13:00:00-03:00'),true);
    assert.equal(await available('2026-12-16T12:00:00-03:00','2026-12-16T15:00:00-03:00'),false);
    assert.equal(await available('2026-12-17T10:00:00-03:00','2026-12-17T12:00:00-03:00'),false);
    assert.equal(await available('2026-07-01T13:00:00Z','2026-07-01T14:00:00Z'),true);
    console.log('[OK] Sin reglas, validación de tramos, horas completas, límites y zona de Chile');
    await set(normalizeWeeklyRules([{day:3,start:'00:00',end:'24:00'},{day:4,start:'00:00',end:'24:00'}],false));
    assert.equal(await available('2026-12-16T00:00:00-03:00','2026-12-18T00:00:00-03:00'),true);
    assert.equal(await available('2026-12-16T00:00:00-03:00','2026-12-19T00:00:00-03:00'),false);
    assert.equal(await available('2026-12-16T00:00:00-03:00','2027-01-16T00:00:00-03:00'),false);
    console.log('[OK] Días completos, continuidad entre días y períodos largos');
    await set(normalizeWeeklyRules(Array.from({length:7},(_,day)=>({day,start:'00:00',end:'24:00'})),false));
    assert.equal(await available('2026-12-16T00:00:00-03:00','2027-01-16T00:00:00-03:00'),true);
    assert.equal(await available('2026-09-05T00:00:00-04:00','2026-09-07T00:00:00-03:00'),true);
    console.log('[OK] Semana completa y transición de horario de verano');
    console.log('Todas las pruebas de disponibilidad habitual completadas.');
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
    await AppDataSource.destroy();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
