#!/usr/bin/env python3
"""Validador da equipe Grok para maltix-roteiro.v1.json (piloto 04/01).

Sem dependências externas. Contrato: documento de integração Maltix-integracao-04-01
e plano de integração do piloto.

Uso:
  python3 validar_maltix.py caminho/maltix-roteiro.v1.json
  python3 validar_maltix.py caminho/maltix-roteiro.v1.json --sem-rede
  python3 validar_maltix.py caminho/maltix-roteiro.v1.json --json

Saída: 0 se não houver erro bloqueante, 1 se houver, 2 se o arquivo não puder ser lido.
Avisos editoriais e divergências de formato não mudam o código de saída.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import datetime
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

EPISODIOS = [f"{i:02d}" for i in range(1, 11)]
TOPO_OBRIGATORIO = ["versao", "entradas", "telas"]
TOPO_CONHECIDO = {
    "versao", "titulo", "subtitulo", "aviso", "guia", "entradas", "titulos", "telas",
}
TELA_OBRIGATORIA = ["id", "episodio", "texto", "opcoes", "urgencia", "moeda", "fontes"]
TELA_CONHECIDA = set(TELA_OBRIGATORIA)
OPCAO_OBRIGATORIA = ["rotulo", "destino"]
FONTE_CAMPOS = ["orgao", "titulo", "url", "data_consulta", "periodo"]
URGENCIAS = {"normal", "hoje"}

SUSPENSE = [
    r"\bg[eê]nio\b",
    r"\bgenie\b",
    r"\bcoruja\b",
    r"finance\s+genie",
    r"\baixquiron\b",
    r"\bniko\b",
]
PRODUTOS = [
    r"consignado",
    r"cr[eé]dito com garantia",
    r"\bserasa\b",
    r"limpa nome",
    r"acordo certo",
    r"portabilidade",
]
PARAR_PAGAR = [
    r"pare de pagar",
    r"deixe de pagar",
    r"atrase de prop[oó]sito",
]
PROMESSAS = [
    r"\bgarantid[oa]s?\b",
    r"sair das d[ií]vidas em\s+\w+",
    r"limpe seu nome",
]
CAMPANHA = [r"campanha"]
ABRIR_CONTA = [r"abrir uma conta"]

CONVITE_OUTRA_DATA = [
    r"escolh\w*\s+(um|uma|outro|outra)\s+(dia|data)",
    r"outro dia",
    r"outra data",
    r"escolha um dia",
    r"quando (voc[eê] )?quiser",
    r"no seu ritmo",
    r"deixe para (depois|outro dia)",
    r"marque um dia",
]

CONFIRMACAO = [
    r"encontrei",
    r"\bfiz\b",
    r"conclu[ií]",
    r"terminei",
    r"j[aá] fiz",
    r"consegui",
    r"confirmo",
    r"passo feito",
]

ACAO = [
    r"\b(abra|procure|anote|confira|confiram|consulte|pe[cç]a|guarde|compare|solicite|"
    r"descreva|separe|some|repita|experimente|escolham|escolha|preserve|proteja|"
    r"verifique|verifiquem|decidam|encontre|volte|inclua|liste)\b",
    r"encontrou|esse foi o passo|passo de hoje|voc[eê] fez",
]

MOEDA_EP1 = "Coragem · Enfrentei minhas contas"

TAXA_CHEQUE = "138,80"
TAXA_ROTATIVO = "452,44"


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return s.casefold()


def palavras(s: str) -> int:
    return len(re.findall(r"\S+", s or ""))


class Relatorio:
    def __init__(self):
        self.erros = []
        self.avisos = []
        self.divergencias = []
        self.info = []
        self.contagens = {}
        self.moedas = {}
        self.urls = []

    def erro(self, msg):
        self.erros.append(msg)

    def aviso(self, msg):
        self.avisos.append(msg)

    def divergencia(self, msg):
        self.divergencias.append(msg)

    def nota(self, msg):
        self.info.append(msg)


def carregar(caminho, rel):
    try:
        with open(caminho, "r", encoding="utf-8") as fh:
            bruto = fh.read()
    except OSError as e:
        rel.erro(f"Não foi possível ler o arquivo: {e}")
        return None, None

    duplicadas = []

    def hook(pares):
        vistos = set()
        for k, _ in pares:
            if k in vistos:
                duplicadas.append(k)
            vistos.add(k)
        return dict(pares)

    try:
        dados = json.loads(bruto, object_pairs_hook=hook)
    except json.JSONDecodeError as e:
        rel.erro(f"JSON inválido: {e}")
        return None, bruto
    if duplicadas:
        rel.erro("Chaves duplicadas no JSON: " + ", ".join(sorted(set(duplicadas))))
    return dados, bruto


def textos_publicos(dados):
    """Percorre strings do JSON com o caminho, para buscas editoriais e de código."""
    saida = []

    def walk(obj, caminho):
        if isinstance(obj, dict):
            for k, v in obj.items():
                walk(v, f"{caminho}.{k}" if caminho else k)
        elif isinstance(obj, list):
            for i, v in enumerate(obj):
                walk(v, f"{caminho}[{i}]")
        elif isinstance(obj, str):
            saida.append((caminho, obj))

    walk(dados, "")
    return saida


PERIGO = [
    (re.compile(r"<\s*script\b", re.I), "tag <script>"),
    (re.compile(r"<\s*/\s*script\b", re.I), "fechamento </script>"),
    (re.compile(r"javascript\s*:", re.I), "javascript:"),
    (re.compile(r"\bon[a-z]+\s*=", re.I), "atributo on*="),
    (re.compile(r"<\s*(iframe|object|embed|link|meta|svg|img)\b", re.I), "tag HTML perigosa"),
    (re.compile(r"data\s*:\s*text/html", re.I), "data:text/html"),
    (re.compile(r"\beval\s*\(", re.I), "eval("),
]


def checar_codigo(dados, rel):
    for caminho, texto in textos_publicos(dados):
        for rx, nome in PERIGO:
            if rx.search(texto):
                rel.erro(f"Conteúdo executável ou HTML perigoso ({nome}) em {caminho}: {texto[:120]!r}")
        if re.search(r"<[a-zA-Z!/]", texto):
            rel.aviso(f"Possível marcação HTML em {caminho}: {texto[:120]!r}")


def checar_esquema(dados, rel):
    if not isinstance(dados, dict):
        rel.erro("A raiz do JSON precisa ser um objeto.")
        return False
    for k in TOPO_OBRIGATORIO:
        if k not in dados:
            rel.erro(f"Campo obrigatório ausente na raiz: {k}")
    extras = sorted(set(dados) - TOPO_CONHECIDO)
    if extras:
        rel.divergencia("Campos extras na raiz, não previstos no exemplo do contrato: " + ", ".join(extras))
    if "versao" in dados and not isinstance(dados["versao"], str):
        rel.erro("versao precisa ser texto.")
    if "entradas" in dados and not isinstance(dados["entradas"], dict):
        rel.erro("entradas precisa ser um objeto ep -> id da tela inicial.")
    if "telas" in dados and not isinstance(dados["telas"], list):
        rel.erro("telas precisa ser uma lista.")
        return False
    if "titulos" in dados and not isinstance(dados["titulos"], dict):
        rel.erro("titulos precisa ser um objeto ep -> título.")
    return isinstance(dados.get("telas"), list) and isinstance(dados.get("entradas"), dict)


def checar_telas(dados, rel):
    telas = dados["telas"]
    ids = []
    por_id = {}
    for i, t in enumerate(telas):
        if not isinstance(t, dict):
            rel.erro(f"telas[{i}] não é um objeto.")
            continue
        faltando = [k for k in TELA_OBRIGATORIA if k not in t]
        if faltando:
            rel.erro(f"telas[{i}] ({t.get('id', '?')}) sem campos: {', '.join(faltando)}")
        extras = sorted(set(t) - TELA_CONHECIDA)
        if extras:
            rel.divergencia(f"Tela {t.get('id', i)} tem campos extras: {', '.join(extras)}")
        tid = t.get("id")
        if not isinstance(tid, str) or not tid.strip():
            rel.erro(f"telas[{i}] tem id inválido.")
            continue
        ids.append(tid)
        if tid in por_id:
            rel.erro(f"ID duplicado: {tid}")
        else:
            por_id[tid] = t
        ep = t.get("episodio")
        if ep not in EPISODIOS:
            rel.erro(f"Tela {tid}: episodio inválido ({ep!r}). Use \"01\" a \"10\".")
        if not isinstance(t.get("texto"), str) or not t.get("texto", "").strip():
            rel.erro(f"Tela {tid}: texto ausente ou vazio.")
        urg = t.get("urgencia")
        if urg not in URGENCIAS:
            rel.erro(f"Tela {tid}: urgencia inválida ({urg!r}). Esperado \"normal\" ou \"hoje\".")
        opcoes = t.get("opcoes")
        if not isinstance(opcoes, list):
            rel.erro(f"Tela {tid}: opcoes precisa ser lista.")
        else:
            for j, o in enumerate(opcoes):
                if not isinstance(o, dict):
                    rel.erro(f"Tela {tid}: opcoes[{j}] não é objeto.")
                    continue
                for k in OPCAO_OBRIGATORIA:
                    if k not in o or not isinstance(o.get(k), str) or not str(o.get(k)).strip():
                        rel.erro(f"Tela {tid}: opcoes[{j}] sem {k} válido.")
                extras_o = sorted(set(o) - set(OPCAO_OBRIGATORIA))
                if extras_o:
                    rel.divergencia(f"Tela {tid}: opção {j} tem campos extras: {', '.join(extras_o)}")
        moeda = t.get("moeda", None)
        if moeda is not None and not isinstance(moeda, (str, dict)):
            rel.erro(f"Tela {tid}: moeda precisa ser null, texto ou objeto.")
        fontes = t.get("fontes")
        if not isinstance(fontes, list):
            rel.erro(f"Tela {tid}: fontes precisa ser lista.")
    if len(ids) != len(set(ids)):
        pass
    return por_id


def nome_moeda(moeda):
    if moeda is None:
        return None
    if isinstance(moeda, str):
        return moeda.strip()
    if isinstance(moeda, dict):
        for k in ("nome", "titulo", "rotulo", "id"):
            if isinstance(moeda.get(k), str):
                return moeda[k].strip()
        return json.dumps(moeda, ensure_ascii=False)
    return str(moeda)


def checar_destinos_e_grafo(dados, por_id, rel):
    entradas = dados.get("entradas") or {}
    for t in por_id.values():
        for o in t.get("opcoes") or []:
            dest = o.get("destino")
            if isinstance(dest, str) and dest not in por_id:
                rel.erro(f"Tela {t['id']}: destino inexistente {dest!r}.")

    # entradas
    chaves = list(entradas.keys())
    faltam = [ep for ep in EPISODIOS if ep not in entradas]
    extras = [k for k in chaves if k not in EPISODIOS]
    if faltam:
        rel.erro("Entradas ausentes para os episódios: " + ", ".join(faltam))
    if extras:
        rel.erro("Entradas com código que a rota ?ep=NN não usa (esperado 01 a 10): " + ", ".join(map(str, extras)))
    for ep, tid in entradas.items():
        if ep not in EPISODIOS:
            continue
        if not isinstance(tid, str) or tid not in por_id:
            rel.erro(f"Entrada {ep} aponta para tela inexistente: {tid!r}.")
            continue
        if por_id[tid].get("episodio") != ep:
            rel.aviso(f"Entrada {ep} abre a tela {tid}, marcada como episódio {por_id[tid].get('episodio')}.")

    # alcançáveis a partir das entradas
    alcancaveis = set()

    def andar(tid, pilha):
        if tid not in por_id or tid in alcancaveis:
            return
        alcancaveis.add(tid)
        for o in por_id[tid].get("opcoes") or []:
            d = o.get("destino")
            if isinstance(d, str):
                andar(d, pilha)

    for tid in entradas.values():
        if isinstance(tid, str):
            andar(tid, [])
    orfas = sorted(set(por_id) - alcancaveis)
    if orfas:
        rel.erro("Telas órfãs (não alcançáveis a partir de nenhuma entrada): " + ", ".join(orfas))

    # ciclos
    BRANCO, CINZA, PRETO = 0, 1, 2
    cor = {tid: BRANCO for tid in por_id}
    ciclos = []

    def dfs(tid, caminho):
        cor[tid] = CINZA
        for o in por_id[tid].get("opcoes") or []:
            d = o.get("destino")
            if d not in por_id:
                continue
            if cor[d] == CINZA:
                ciclos.append(" > ".join(caminho + [tid, d]))
            elif cor[d] == BRANCO:
                dfs(d, caminho + [tid])
        cor[tid] = PRETO

    for tid in list(por_id):
        if cor[tid] == BRANCO:
            dfs(tid, [])
    if ciclos:
        rel.erro("Ciclo no grafo (pode impedir o fim do percurso): " + " | ".join(ciclos[:8]))

    # percursos: caminhos simples da entrada até uma tela sem opções
    percursos = []

    def caminhos(tid, caminho, vistos):
        if tid not in por_id:
            return
        t = por_id[tid]
        ops = t.get("opcoes") or []
        if not ops:
            percursos.append(caminho + [tid])
            return
        for o in ops:
            d = o.get("destino")
            if d in vistos:
                continue
            caminhos(d, caminho + [tid], vistos | {tid})

    por_ep = {}
    for ep in EPISODIOS:
        tid = entradas.get(ep)
        antes = len(percursos)
        if isinstance(tid, str) and tid in por_id:
            caminhos(tid, [], set())
        por_ep[ep] = len(percursos) - antes

    rel.contagens["episodios_com_entrada"] = sum(1 for ep in EPISODIOS if ep in entradas)
    rel.contagens["telas"] = len(dados.get("telas") or [])
    rel.contagens["ids_unicos"] = len(por_id)
    rel.contagens["percursos"] = len(percursos)
    rel.contagens["percursos_por_episodio"] = por_ep
    rel.contagens["opcoes"] = sum(len(t.get("opcoes") or []) for t in por_id.values())
    rel.contagens["telas_finais"] = sum(1 for t in por_id.values() if not (t.get("opcoes") or []))

    esperado = {"episodios": 10, "telas": 35, "percursos": 32}
    for k, v in esperado.items():
        obtido = rel.contagens["episodios_com_entrada"] if k == "episodios" else rel.contagens[k]
        if obtido != v:
            rel.aviso(f"Contagem de {k}: {obtido}, a equipe Codex informou {v}.")
        else:
            rel.nota(f"Contagem de {k}: {obtido}, igual ao informado pela equipe Codex ({v}).")

    # becos: tela não final sem destino válido, ou final inalcançável — já coberto.
    # Tela com opções, mas todas quebradas:
    for t in por_id.values():
        ops = t.get("opcoes") or []
        if ops and all(o.get("destino") not in por_id for o in ops):
            rel.erro(f"Tela {t['id']} é beco sem saída: nenhuma opção leva a uma tela existente.")

    # ação concreta nas telas finais (uma vez por tela final)
    finais_vistas = set()
    for caminho in percursos:
        fim = por_id.get(caminho[-1])
        if not fim or fim["id"] in finais_vistas:
            continue
        finais_vistas.add(fim["id"])
        texto = fim.get("texto") or ""
        if not any(re.search(p, texto, re.I) for p in ACAO):
            rel.aviso(
                f"Tela final {fim['id']} sem ação concreta clara no texto: {texto[:140]!r}"
            )

    # links entre episódios
    for t in por_id.values():
        for o in t.get("opcoes") or []:
            d = por_id.get(o.get("destino"))
            if d and d.get("episodio") != t.get("episodio"):
                rel.aviso(f"Tela {t['id']} (ep. {t.get('episodio')}) leva a {d['id']} (ep. {d.get('episodio')}).")

    return percursos


def checar_navegacao(dados, por_id, rel):
    """O contrato pede que seja sempre possível sair, voltar ou trocar de assunto.

    O JSON não tem campo para isso. Se as telas também não oferecem essas opções,
    registramos divergência de formato e a recomendação de controles fixos no site.
    """
    rotulos_nav = re.compile(r"voltar|sair|trocar de assunto|menu|outro caminho|parar por aqui", re.I)
    telas_com_saida = []
    for t in por_id.values():
        for o in t.get("opcoes") or []:
            if rotulos_nav.search(o.get("rotulo") or ""):
                telas_com_saida.append(t["id"])
                break
    campos_nav = [k for k in dados if re.search(r"voltar|sair|naveg|menu", k, re.I)]
    if not campos_nav:
        rel.divergencia(
            "Não há campo no JSON para voltar, sair ou trocar de assunto. "
            "As telas finais têm opcoes vazias. O site precisa oferecer controles fixos "
            "(\"Voltar\", \"Ver os episódios\" / trocar de assunto e volta à página da Lu) em todas as telas."
        )
    finais_sem_opcao = [t["id"] for t in por_id.values() if not (t.get("opcoes") or [])]
    if finais_sem_opcao and not telas_com_saida:
        rel.aviso("Nenhuma opção do conteúdo oferece sair, voltar ou trocar de assunto.")
    elif finais_sem_opcao:
        rel.nota(
            "Opções de pausa/saída no conteúdo aparecem em: "
            + ", ".join(sorted(set(telas_com_saida)))
            + ". Mesmo assim, voltar e trocar de assunto dependem de controles do site."
        )


def checar_urgencia(por_id, rel):
    for t in por_id.values():
        if t.get("urgencia") != "hoje":
            continue
        blob = t.get("texto") or ""
        for o in t.get("opcoes") or []:
            blob += " " + (o.get("rotulo") or "")
        for p in CONVITE_OUTRA_DATA:
            if re.search(p, blob, re.I):
                rel.erro(
                    f"Tela {t['id']} tem urgencia \"hoje\" e ainda convida a escolher outra data ({p})."
                )
                break
        else:
            rel.nota(f"Tela {t['id']} tem urgencia \"hoje\" e não convida a escolher outra data.")


def checar_moedas(dados, por_id, rel):
    entradas = set((dados.get("entradas") or {}).values())
    # quem aponta para cada tela
    pais = defaultdict(list)
    for t in por_id.values():
        for o in t.get("opcoes") or []:
            pais[o.get("destino")].append((t["id"], o.get("rotulo") or ""))

    por_ep = {ep: [] for ep in EPISODIOS}
    for t in por_id.values():
        nome = nome_moeda(t.get("moeda"))
        if not nome:
            continue
        ep = t.get("episodio")
        por_ep.setdefault(ep, []).append({"tela": t["id"], "moeda": nome})
        if t["id"] in entradas:
            rel.erro(f"Tela de entrada {t['id']} já mostra moeda ({nome}) antes de qualquer confirmação.")
        chegadas = pais.get(t["id"], [])
        if not chegadas:
            rel.erro(f"Tela {t['id']} mostra moeda ({nome}) e não é alcançada por nenhuma opção de confirmação.")
        for origem, rotulo in chegadas:
            if not any(re.search(p, rotulo, re.I) for p in CONFIRMACAO):
                rel.erro(
                    f"Moeda em {t['id']} ({nome}) é alcançada por \"{rotulo}\" (de {origem}), que não parece confirmação do passo."
                )
            else:
                rel.nota(
                    f"Moeda em {t['id']} ({nome}) só é alcançada por confirmação: \"{rotulo}\" (de {origem})."
                )
        if isinstance(t.get("moeda"), str):
            rel.divergencia(
                f"Tela {t['id']}: moeda é o texto {t['moeda']!r}. O site consegue exibir o nome, "
                "mas o contrato não define se a moeda traz o nome da conquista, o id da arte e o aviso de simbólica."
            )
    rel.moedas = {ep: por_ep.get(ep, []) for ep in EPISODIOS}

    ep1 = por_ep.get("01") or []
    nomes = [m["moeda"] for m in ep1]
    if not nomes:
        rel.aviso("Ep. 1 não declara moeda.")
    else:
        for n in nomes:
            if norm(n) != norm(MOEDA_EP1) and norm(MOEDA_EP1) not in norm(n):
                rel.aviso(
                    f"Moeda do ep. 1 está como {n!r}. O vídeo produzido usa \"{MOEDA_EP1}\"."
                )
    for ep, lista in por_ep.items():
        for m in lista:
            if "quitacao" in norm(m["moeda"]) and ep != "final":
                rel.aviso(
                    f"\"Quitação\" aparece como moeda no ep. {ep}, tela {m['tela']}: {m['moeda']!r}. "
                    "A Quitação não deve ser moeda comum de episódio."
                )
    # quitação em qualquer texto
    return por_ep


def checar_fontes(por_id, rel):
    urls = {}
    sem_periodo = 0
    total = 0
    for t in por_id.values():
        fontes = t.get("fontes")
        if not isinstance(fontes, list):
            continue
        if not fontes:
            rel.aviso(f"Tela {t['id']} não tem fontes.")
        for i, f in enumerate(fontes):
            total += 1
            if not isinstance(f, dict):
                rel.erro(f"Tela {t['id']}: fontes[{i}] não é objeto.")
                continue
            for campo in ("orgao", "titulo", "url", "data_consulta"):
                if not isinstance(f.get(campo), str) or not f.get(campo, "").strip():
                    rel.erro(f"Tela {t['id']}: fonte {i} sem {campo}.")
            if "periodo" not in f or f.get("periodo") in (None, ""):
                sem_periodo += 1
            url = f.get("url")
            if isinstance(url, str) and url:
                if not re.match(r"https://", url):
                    rel.erro(f"Tela {t['id']}: URL de fonte não é https: {url}")
                urls.setdefault(url, []).append(t["id"])
            data = f.get("data_consulta")
            if isinstance(data, str) and data:
                try:
                    datetime.strptime(data, "%Y-%m-%d")
                except ValueError:
                    rel.erro(f"Tela {t['id']}: data_consulta fora do formato AAAA-MM-DD: {data!r}")
            extras = sorted(set(f) - set(FONTE_CAMPOS))
            if extras:
                rel.divergencia(f"Tela {t['id']}: fonte com campos extras: {', '.join(extras)}")
    if sem_periodo:
        rel.divergencia(
            f"{sem_periodo} de {total} fontes não têm o campo \"periodo\". "
            "O contrato pede órgão, título, URL, data de consulta e período de referência quando houver taxa. "
            "Nenhuma tela cita taxa numérica, então isto é divergência de formato, não erro de conteúdo. "
            "Sugestão: incluir \"periodo\" (texto ou null) em cada fonte, para o rodapé datado ficar uniforme."
        )
    rel.urls = sorted(urls)
    rel.contagens["fontes"] = total
    rel.contagens["urls_distintas"] = len(urls)
    return urls


def checar_urls(urls, rel, sem_rede):
    resultados = []
    if sem_rede:
        rel.nota("Checagem de URLs pulada (--sem-rede).")
        rel.contagens["urls"] = resultados
        return
    for url in sorted(urls):
        status = None
        metodo = None
        erro = None
        for metodo_tentado in ("HEAD", "GET"):
            try:
                req = Request(url, method=metodo_tentado, headers={"User-Agent": "Mozilla/5.0 (validador Maltix)"})
                with urlopen(req, timeout=25) as resp:
                    status = resp.status
                    metodo = metodo_tentado
                    if status and status < 400:
                        break
            except HTTPError as e:
                status = e.code
                metodo = metodo_tentado
                erro = str(e)
            except (URLError, TimeoutError, OSError) as e:
                erro = str(e)
                metodo = metodo_tentado
        ok = isinstance(status, int) and 200 <= status < 400
        resultados.append({"url": url, "status": status, "metodo": metodo, "ok": ok, "erro": None if ok else erro, "telas": urls[url]})
        if not ok:
            rel.aviso(f"Fonte não respondeu com sucesso: {url} (status {status}, {erro}).")
        else:
            rel.nota(f"Fonte respondeu {status} ({metodo}): {url}")
    rel.contagens["urls"] = resultados


def buscar(padroes, texto):
    achados = []
    for p in padroes:
        if re.search(p, texto, re.I):
            achados.append(p)
    return achados


def checar_editorial(dados, por_id, rel):
    for caminho, texto in textos_publicos(dados):
        if buscar(SUSPENSE, texto):
            rel.aviso(f"Palavra do suspense em texto público ({caminho}): {texto[:160]!r}")
        if buscar(PRODUTOS, texto):
            # "bem em garantia" não é produto; o padrão exige "crédito com garantia"
            rel.aviso(f"Possível produto financeiro ({caminho}): {texto[:180]!r}")
        if buscar(PARAR_PAGAR, texto):
            rel.aviso(f"Sugestão de parar de pagar ({caminho}): {texto[:160]!r}")
        if buscar(PROMESSAS, texto):
            rel.aviso(f"Possível promessa de resultado ({caminho}): {texto[:160]!r}")
        if buscar(CAMPANHA, texto):
            rel.aviso(f"Palavra \"campanha\" ({caminho}): {texto[:160]!r}")
        if buscar(ABRIR_CONTA, texto):
            rel.aviso(f"Expressão \"abrir uma conta\" ({caminho}): {texto[:160]!r}")
        if "quitacao" in norm(texto) and "moeda" in norm(texto):
            rel.aviso(f"Menção a moeda de quitação ({caminho}): {texto[:160]!r}")

    for t in por_id.values():
        n = palavras(t.get("texto") or "")
        if n > 150:
            rel.aviso(f"Tela {t['id']} tem {n} palavras (acima de ~150).")

    # taxas
    blob = "\n".join(txt for _, txt in textos_publicos(dados))
    taxas = re.findall(r"\d{1,3}(?:\.\d{3})*,\d+\s*%|\d+(?:[.,]\d+)?\s*%", blob)
    if taxas:
        for tx in taxas:
            limpo = tx.replace(" ", "")
            if TAXA_CHEQUE not in limpo and TAXA_ROTATIVO not in limpo:
                rel.aviso(
                    f"Taxa citada ({tx}) diferente das referências do BC de nov/2026 "
                    f"(cheque especial {TAXA_CHEQUE}% a.a. e rotativo {TAXA_ROTATIVO}% a.a.)."
                )
    else:
        rel.nota("Nenhuma taxa percentual citada no JSON.")

    # ep 1: valor total, não vencimento
    telas_ep1 = [t for t in por_id.values() if t.get("episodio") == "01"]
    blob1 = []
    for t in telas_ep1:
        blob1.append(t.get("texto") or "")
        for o in t.get("opcoes") or []:
            blob1.append(o.get("rotulo") or "")
    texto1 = "\n".join(blob1)
    tem_total = re.search(r"valor total|total da fatura", texto1, re.I)
    tem_venc = re.search(r"vencimento", texto1, re.I)
    if not tem_total:
        rel.aviso("Ep. 1 não pede o valor total da fatura, que é o passo do vídeo produzido.")
    else:
        rel.nota("Ep. 1 pede o valor total da fatura, como o vídeo produzido.")
    if tem_venc:
        rel.aviso("Ep. 1 menciona vencimento. O vídeo produzido pede o valor total, não o vencimento.")
    else:
        rel.nota("Ep. 1 não pede o vencimento.")

    aviso = dados.get("aviso")
    esperado = "Conteúdo educativo. Não substitui orientação financeira ou jurídica individual."
    if not isinstance(aviso, str) or esperado not in aviso:
        rel.aviso("O campo aviso não contém exatamente: " + esperado)
    else:
        rel.nota("O aviso educativo obrigatório está presente.")


def veredito(rel):
    if rel.erros:
        return "reprovado"
    if rel.avisos or rel.divergencias:
        return "aprovado com avisos"
    return "aprovado"


def main(argv=None):
    p = argparse.ArgumentParser(description="Validador do maltix-roteiro.v1.json")
    p.add_argument("arquivo")
    p.add_argument("--sem-rede", action="store_true")
    p.add_argument("--json", action="store_true", help="imprime o resultado em JSON")
    args = p.parse_args(argv)

    rel = Relatorio()
    dados, _ = carregar(args.arquivo, rel)
    if dados is None:
        print_resultado(rel, args.json)
        return 2 if any("ler o arquivo" in e for e in rel.erros) else 1

    checar_codigo(dados, rel)
    if checar_esquema(dados, rel):
        por_id = checar_telas(dados, rel)
        checar_destinos_e_grafo(dados, por_id, rel)
        checar_navegacao(dados, por_id, rel)
        checar_urgencia(por_id, rel)
        checar_moedas(dados, por_id, rel)
        urls = checar_fontes(por_id, rel)
        checar_urls(urls, rel, args.sem_rede)
        checar_editorial(dados, por_id, rel)

    print_resultado(rel, args.json)
    return 1 if rel.erros else 0


def print_resultado(rel, como_json):
    resultado = {
        "veredito": veredito(rel),
        "contagens": rel.contagens,
        "erros_bloqueantes": rel.erros,
        "avisos_editoriais": rel.avisos,
        "divergencias_formato": rel.divergencias,
        "notas": rel.info,
        "moedas_por_episodio": rel.moedas,
    }
    if como_json:
        json.dump(resultado, sys.stdout, ensure_ascii=False, indent=2)
        sys.stdout.write("\n")
        return
    print("Veredito:", resultado["veredito"])
    print("Contagens:", json.dumps(rel.contagens, ensure_ascii=False))
    print("\nErros bloqueantes:", len(rel.erros))
    for e in rel.erros:
        print(" -", e)
    print("\nAvisos editoriais:", len(rel.avisos))
    for a in rel.avisos:
        print(" -", a)
    print("\nDivergências de formato:", len(rel.divergencias))
    for d in rel.divergencias:
        print(" -", d)
    print("\nMoedas por episódio:")
    for ep, lista in (rel.moedas or {}).items():
        if lista:
            print(f"  {ep}: " + "; ".join(f"{m['moeda']} ({m['tela']})" for m in lista))
        else:
            print(f"  {ep}: —")
    print("\nNotas:")
    for n in rel.info:
        print(" -", n)


if __name__ == "__main__":
    sys.exit(main())
