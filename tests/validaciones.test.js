import test from "node:test";
import assert from "node:assert/strict";
import { validarCorreo, validarDni, validarProducto, validarRuc } from "../js/utils/validaciones.js";

test("DNI y RUC requieren su longitud exacta", () => {
  assert.equal(validarDni("12345678"), "12345678");
  assert.equal(validarRuc("20123456789"), "20123456789");
  assert.throws(() => validarDni("123"), /8 dígitos/);
  assert.throws(() => validarRuc("123"), /11 dígitos/);
});

test("el correo se normaliza y valida", () => {
  assert.equal(validarCorreo(" USUARIO@EJEMPLO.COM "), "usuario@ejemplo.com");
  assert.throws(() => validarCorreo("correo-invalido"), /correo válido/);
});

test("el producto acepta stock entero y rechaza fracciones", () => {
  const datos = { codigo: "med-01", nombre: "Medicamento", categoria: "Analgésico", precioCompra: 1, precio: 2, stock: 5, stockMinimo: 2, estado: "Activo" };
  assert.equal(validarProducto(datos).codigo, "MED-01");
  assert.throws(() => validarProducto({ ...datos, stock: 1.5 }), /unidades enteras/);
});

test("el producto rechaza fechas imposibles", () => {
  const datos = { codigo: "MED-01", nombre: "Medicamento", categoria: "Analgésico", precioCompra: 1, precio: 2, stock: 5, stockMinimo: 2, estado: "Activo", fechaVencimiento: "2026-02-30" };
  assert.throws(() => validarProducto(datos), /fecha de vencimiento/);
});
