import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFESSIONAL_SERVICES } from '../src/data/professionalServices.ts';

test('catálogo profesional incluye 75 servicios con fichas completas y 9 áreas', () => {
  assert.equal(PROFESSIONAL_SERVICES.length, 75);
  assert.equal(new Set(PROFESSIONAL_SERVICES.map((service) => service.category)).size, 9);
  assert.equal(new Set(PROFESSIONAL_SERVICES.map((service) => service.id)).size, 75);
  assert.equal(new Set(PROFESSIONAL_SERVICES.map((service) => service.name.trim().toLowerCase())).size, 75, 'Los nombres de servicios deben ser únicos');
  assert.equal(
    new Set(PROFESSIONAL_SERVICES.map((service) => service.procedures.map((step) => step.trim().toLowerCase()).join('|'))).size,
    75,
    'Cada servicio debe tener una secuencia de procedimientos distinta; no duplicar fichas genéricas',
  );

  for (const service of PROFESSIONAL_SERVICES) {
    assert.ok(service.name.trim(), `Servicio sin nombre: ${service.id}`);
    assert.ok(service.description.trim(), `Servicio sin descripción: ${service.name}`);
    assert.ok(service.deliverables.length > 0, `Sin entregables: ${service.name}`);
    assert.ok(service.evidence.length > 0, `Sin documentación base: ${service.name}`);
    assert.ok(service.procedures.length > 0, `Sin procedimientos: ${service.name}`);
    assert.ok(service.scopeNote.trim(), `Sin nota de alcance: ${service.name}`);
  }
});
