import test from "node:test";
import assert from "node:assert/strict";
import { agruparItems, huellaVenta, validarProductoVenta } from "../js/domain/operaciones.js";

test("agruparItems suma productos repetidos y ordena el resultado", () => {
  assert.deepEqual(
    agruparItems([
      { productoId: "prod_b", cantidad: 1 },
      { productoId: "prod_a", cantidad: 2 },
      { productoId: "prod_b", cantidad: 3 }
    ]),
    [
      { productoId: "prod_a", cantidad: 2 },
      { productoId: "prod_b", cantidad: 4 }
    ]
  );
});

test("agruparItems rechaza cantidades inválidas", () => {
  assert.throws(() => agruparItems([{ productoId: "prod_a", cantidad: 0 }]), /Cantidad o producto/);
  assert.throws(() => agruparItems([{ productoId: "prod_a", cantidad: 1.5 }]), /Cantidad o producto/);
});

test("validarProductoVenta calcula el subtotal cuando existe stock", () => {
  assert.deepEqual(
    validarProductoVenta({ nombre: "Paracetamol", estado: "Activo", stock: 10, precio: 2.5 }, 4),
    { stock: 10, precio: 2.5, subtotal: 10 }
  );
});

test("validarProductoVenta bloquea una cantidad mayor al stock", () => {
  assert.throws(
    () => validarProductoVenta({ nombre: "Paracetamol", estado: "Activo", stock: 3, precio: 2.5 }, 4),
    error => error.code === "failed-precondition"
  );
});

test("validarProductoVenta permite vender exactamente el stock disponible", () => {
  assert.deepEqual(
    validarProductoVenta({ nombre: "Paracetamol", estado: "Activo", stock: 4, precio: 2.5 }, 4),
    { stock: 4, precio: 2.5, subtotal: 10 }
  );
});

test("huellaVenta es estable aunque los artículos lleguen en otro orden", () => {
  const base = { clienteId: "cliente_1", metodoPago: "Efectivo" };
  const primera = huellaVenta({ ...base, items: [{ productoId: "b", cantidad: 1 }, { productoId: "a", cantidad: 2 }] });
  const segunda = huellaVenta({ ...base, items: [{ productoId: "a", cantidad: 2 }, { productoId: "b", cantidad: 1 }] });
  assert.equal(primera, segunda);
});
