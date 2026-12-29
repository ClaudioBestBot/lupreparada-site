#!/usr/bin/env node
"use strict";

var calc = require("../maltix-calc.js");
var falhas = 0;

function ok(cond, msg) {
  if (!cond) {
    falhas += 1;
    console.error("FALHOU:", msg);
  } else {
    console.log("ok:", msg);
  }
}

ok(calc.parseValor("") === 0, "campo vazio vale 0");
ok(calc.parseValor("1500") === 1500, "inteiro");
ok(calc.parseValor("1.500,50") === 1500.5, "formato brasileiro com milhar");
ok(calc.parseValor("1500,5") === 1500.5, "vírgula decimal");
ok(calc.parseValor("1500.50") === 1500.5, "ponto decimal");
ok(calc.parseValor("R$ 2.300") === 2300, "milhar brasileiro sem centavos");
ok(calc.parseValor("abc") === null, "texto inválido");
ok(calc.parseValor("-10") === null, "valor negativo");

var sobra = calc.calcularFamilia({ renda: "3000", gastos: "2300", dividas: "450" });
ok(sobra.ok && sobra.tipo === "sobra", "3000 - 2300 - 450 = sobra");
ok(sobra.valor === "R$ 250,00", "sobra de R$ 250,00");
ok(sobra.mensagem === calc.MSG_SOBRA, "mensagem calma de sobra");
ok(sobra.linkEpisodio1 === false, "sobra não pede o episódio 1");

var falta = calc.calcularFamilia({ renda: "2.000,00", gastos: "1.800", dividas: "400" });
ok(falta.ok && falta.tipo === "falta", "2000 - 1800 - 400 = falta");
ok(falta.valor === "R$ 200,00", "falta de R$ 200,00");
ok(falta.mensagem === calc.MSG_FALTA, "mensagem calma de falta");
ok(falta.linkEpisodio1 === true, "falta aponta para o episódio 1");

var parcial = calc.calcularFamilia({ renda: "1000", gastos: "", dividas: "" });
ok(parcial.ok && parcial.tipo === "sobra" && parcial.valor === "R$ 1.000,00", "campos opcionais vazios");

var zero = calc.calcularFamilia({ renda: "100", gastos: "40", dividas: "60" });
ok(zero.ok && zero.tipo === "equilibrio", "saldo zero");

var vazio = calc.calcularFamilia({ renda: "", gastos: "", dividas: "" });
ok(!vazio.ok && vazio.vazio, "todos vazios pedem preenchimento calmo");

var invalido = calc.calcularFamilia({ renda: "dez", gastos: "10", dividas: "0" });
ok(!invalido.ok && !invalido.vazio, "entrada inválida");

var texto = JSON.stringify(sobra) + JSON.stringify(falta);
ok(!/empr[eé]stimo|consignado|cart[aã]o|banco|serasa/i.test(texto), "sem produto financeiro");

if (falhas) {
  console.error(falhas + " falha(s) na calculadora.");
  process.exit(1);
}
console.log("Calculadora: todos os testes de lógica passaram.");
