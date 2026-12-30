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

ok(calc.parseValor("") === null, "campo vazio não vira zero");
ok(calc.parseValor("0") === 0, "zero digitado é válido");
ok(calc.parseValor("1500") === 1500, "inteiro");
ok(calc.parseValor("1.500,50") === 1500.5, "formato brasileiro com milhar");
ok(calc.parseValor("1500,5") === 1500.5, "vírgula decimal");
ok(calc.parseValor("1500.50") === 1500.5, "ponto decimal");
ok(calc.parseValor("R$ 2.300") === 2300, "milhar brasileiro sem centavos");
ok(calc.parseValor("abc") === null, "texto inválido");
ok(calc.parseValor("-10") === null, "valor negativo");

var sobra = calc.calcularFamilia({ renda: "3000", gastos: "2300", dividas: "450" });
ok(sobra.ok && sobra.tipo === "sobra" && sobra.centavos === 25000, "3000 - 2300 - 450 = +250");
ok(sobra.titulo === "Sobra: R$ 250,00", "mostra Sobra: R$ 250,00");
ok(sobra.mensagem === calc.MSG_SOBRA, "mensagem 🐾 de sobra");
ok(sobra.parcial === false, "sobra completa");

var zero = calc.calcularFamilia({ renda: "3000", gastos: "2300", dividas: "700" });
ok(zero.ok && zero.tipo === "equilibrio" && zero.centavos === 0, "3000 - 2300 - 700 = zero");
ok(zero.mensagem === calc.MSG_ZERO, "mensagem calma de equilíbrio");
ok(zero.mensagem.indexOf("não há folga nos gastos registrados") !== -1, "equilíbrio fala da falta de folga");

var falta = calc.calcularFamilia({ renda: "3000", gastos: "2300", dividas: "750" });
ok(falta.ok && falta.tipo === "falta" && falta.centavos === -5000, "3000 - 2300 - 750 = -50");
ok(falta.titulo === "Falta: R$ 50,00", "mostra Falta: R$ 50,00");
ok(falta.mensagem === calc.MSG_FALTA, "mensagem 🐾 de déficit");
ok(falta.linkEpisodio1 === true, "falta completa aponta para o episódio 1");

var parcial450 = calc.calcularFamilia({ renda: "3000", gastos: "2300", dividas: "" });
ok(parcial450.ok && parcial450.tipo === "parcial" && parcial450.parcial === true, "parcelas em branco = parcial");
ok(parcial450.notaParcial === "Estimativa parcial. Faltam valores para saber quanto sobra ou falta.", "texto da estimativa parcial");
ok(!parcial450.mensagem, "parcial não mostra mensagem de sobra ou falta");
ok(parcial450.centavos === null && !parcial450.valor, "parcial não calcula sobra nem falta");

var zeroExplicito = calc.calcularFamilia({ renda: "3000", gastos: "2300", dividas: "0" });
ok(zeroExplicito.ok && zeroExplicito.tipo === "sobra" && zeroExplicito.centavos === 70000, "parcelas 0 explícito = +700");
ok(zeroExplicito.parcial === false, "zero digitado conta como preenchido");
ok(zeroExplicito.titulo === "Sobra: R$ 700,00", "mostra Sobra: R$ 700,00");

var vazio = calc.calcularFamilia({ renda: "", gastos: "", dividas: "" });
ok(!vazio.ok && vazio.vazio, "todos vazios pedem preenchimento");
ok(vazio.erro === calc.MSG_VAZIO, "pedido para preencher os valores");

var invalido = calc.calcularFamilia({ renda: "dez", gastos: "10", dividas: "0" });
ok(!invalido.ok && !invalido.vazio, "entrada inválida");

var texto = JSON.stringify(sobra) + JSON.stringify(falta) + JSON.stringify(zero) + JSON.stringify(parcial450);
ok(!/empr[eé]stimo|consignado|cart[aã]o|banco|serasa/i.test(texto), "sem produto financeiro");
ok(texto.indexOf("negociação") === -1 || sobra.mensagem.indexOf("novo compromisso") !== -1, "parcial e falta não sugerem negociação");
ok(parcial450.notaParcial.indexOf("negociação") === -1, "parcial não sugere negociação");

if (falhas) {
  console.error(falhas + " falha(s) na calculadora.");
  process.exit(1);
}
console.log("Calculadora: todos os testes de lógica passaram.");
