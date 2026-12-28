#!/usr/bin/env python3
"""Converte uma exportação de movimentos financeiros do Omie (.xlsx ou .csv)
para o CSV do dashboard BeBee Finanças:

    mes,empresa,projeto,centro_custo,tipo,categoria,valor

Uso:
    python3 -I converter_omie.py ARQUIVO_OMIE [--empresa "Nome da Empresa"] [--saida lancamentos.csv]
            [--data emissao|vencimento|pagamento]

As colunas do Omie são reconhecidas pelo nome do cabeçalho (sem diferenciar
acentos e maiúsculas). Se alguma coluna obrigatória não for encontrada, o
script lista os cabeçalhos do arquivo para ajustar o mapa ALIASES abaixo.
"""
import argparse, csv, re, sys, unicodedata
from datetime import datetime, date

def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()

ALIASES = {
    "emissao": ["data de emissao", "emissao", "dt emissao", "data emissao"],
    "vencimento": ["data de vencimento", "vencimento", "dt vencimento"],
    "pagamento": ["data de pagamento", "data do pagamento", "data de recebimento", "data pagamento recebimento",
                  "data de pagamento recebimento", "data da baixa", "pagamento", "data de liquidacao"],
    "natureza": ["natureza", "tipo de lancamento", "receita despesa", "pagar receber"],
    "categoria": ["categoria", "categoria financeira", "descricao da categoria"],
    "departamento": ["departamento", "departamentos", "centro de custo", "centro de custos"],
    "projeto": ["projeto", "projetos"],
    "valor": ["valor", "valor do documento", "valor documento", "valor liquido", "valor total", "valor da conta"],
    "situacao": ["situacao", "status"],
    "empresa": ["empresa", "razao social da empresa"],
}

def acha(headers, campo):
    hn = [norm(h) for h in headers]
    for a in ALIASES[campo]:
        if a in hn:
            return hn.index(a)
    for a in ALIASES[campo]:
        for i, h in enumerate(hn):
            if h.startswith(a):
                return i
    return None

def le_brutas(path):
    if path.lower().endswith((".xlsx", ".xlsm", ".xls")):
        import openpyxl
        ws = openpyxl.load_workbook(path, read_only=True, data_only=True).active
        rows = [list(r) for r in ws.iter_rows(values_only=True)]
    else:
        raw = open(path, "rb").read()
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                txt = raw.decode(enc); break
            except UnicodeDecodeError:
                continue
        amostra = "\n".join(txt.splitlines()[:30])
        sep = ";" if amostra.count(";") > amostra.count(",") else ("\t" if amostra.count("\t") > amostra.count(",") else ",")
        rows = list(csv.reader(txt.splitlines(), delimiter=sep))
    return rows

def acha_cabecalho(rows):
    # o cabeçalho é a primeira linha que tem uma coluna de valor e uma de data
    for i, r in enumerate(rows[:30]):
        if acha(r, "valor") is not None and (acha(r, "emissao") is not None or acha(r, "vencimento") is not None
                                             or acha(r, "pagamento") is not None):
            return rows[i], rows[i + 1:]
    sys.exit("Não encontrei o cabeçalho. Primeiras linhas:\n" + "\n".join(map(str, rows[:10])))

def num(v):
    if v is None or v == "":
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r"[^\d,.\-]", "", str(v))
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None

def mes(v):
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m")
    s = str(v or "").strip()
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}"
    m = re.match(r"(\d{4})-(\d{2})", s)
    return f"{m.group(1)}-{m.group(2)}" if m else None

def tipo(nat, valor):
    n = norm(nat)
    if n in ("r", "cr", "receita", "receber", "contas a receber", "entrada", "recebimento"):
        return "Receita"
    if n in ("p", "cp", "despesa", "pagar", "contas a pagar", "saida", "pagamento"):
        return "Despesa"
    return "Receita" if valor >= 0 else "Despesa"


MESES = {"jan": 1, "fev": 2, "mar": 3, "abr": 4, "mai": 5, "jun": 6, "jul": 7, "ago": 8, "set": 9, "out": 10, "nov": 11, "dez": 12}

def mes_pivot(ano, m, data):
    if data not in (None, ""):
        r = mes(data)
        if r:
            return r
    if ano in (None, "") or m in (None, ""):
        return None
    a = int(num(ano) or 0)
    n = num(m)
    if n is None:
        n = MESES.get(norm(m)[:3])
    return f"{a:04d}-{int(n):02d}" if a and n else None

def le_pivot(rows, empresa):
    """Relatório 'Contas a Pagar e a Receber - Por Categoria' exportado como tabela dinâmica:
    grupos de colunas 'Contas a Receber' / 'Contas a Pagar' / 'Totais', cada um com 'Soma de Valor da Conta'.
    Os campos de linha (Ano, Mês, Departamento, Projeto, Categoria) ficam à esquerda e podem não se repetir.
    Linhas de subtotal e total são ignoradas para não contar em dobro."""
    sub = next(i for i, r in enumerate(rows[:40]) if any("soma de valor da conta" in norm(c) for c in r))
    g = next(i for i in range(sub, max(-1, sub - 4), -1)
             if any(norm(c) in ("contas a receber", "contas a pagar") for c in rows[i]))
    largura = max(len(rows[g]), len(rows[sub]))
    grupo, atual = [], ""
    for j in range(largura):
        c = rows[g][j] if j < len(rows[g]) else None
        if c not in (None, ""):
            atual = norm(c)
        grupo.append(atual)
    subn = [norm(rows[sub][j]) if j < len(rows[sub]) else "" for j in range(largura)]
    def col_valor(chave):
        for j in range(largura):
            if chave in grupo[j] and "valor da conta" in subn[j]:
                return j
        return None
    cr, cp = col_valor("receber"), col_valor("pagar")
    if cr is None and cp is None:
        sys.exit(f"Não achei 'Soma de Valor da Conta' em Contas a Receber/Pagar. Cabeçalhos: {rows[g]} / {rows[sub]}")
    primeira = min(j for j in (cr, cp) if j is not None)
    nomes = []
    for j in range(primeira):
        n = subn[j] or (norm(rows[g][j]) if j < len(rows[g]) else "")
        nomes.append(n)
    def papel(*chaves):
        for j, n in enumerate(nomes):
            if any(n == k or n.endswith(" " + k) or n.startswith(k) for k in chaves):
                return j
        return None
    pa = papel("ano", "data de emissao ano")
    pm = next((j for j, n in enumerate(nomes) if n.endswith("mes") or n == "mes"), None)
    pdt = next((j for j, n in enumerate(nomes) if n.startswith("data") and not n.endswith(("ano", "mes", "dia"))), None)
    pdep, pproj, pcat = papel("departamento", "centro de custo"), papel("projeto"), papel("categoria")
    print("Campos de linha:", nomes, "| receber col", cr, "| pagar col", cp, file=sys.stderr)
    if pa is None and pdt is None:
        sys.exit("A tabela não tem Ano/Mês nem data nas linhas. Coloque 'Data de Emissão.Ano' e '.Mês' como campos de LINHA.")
    out, ign, ultimo = [], 0, [None] * primeira
    for r in rows[sub + 1:]:
        lab = [r[j] if j < len(r) else None for j in range(primeira)]
        if any("total" in norm(c) for c in lab) or not any(c not in (None, "") for c in r):
            ign += 1
            continue
        # campos de linha não repetidos: herda o de cima (só para níveis acima do que mudou)
        mudou = next((j for j, c in enumerate(lab) if c not in (None, "")), primeira)
        lab = [ultimo[j] if j < mudou and lab[j] in (None, "") else lab[j] for j in range(primeira)]
        ultimo = lab
        if lab and lab[-1] in (None, ""):
            ign += 1  # linha de grupo sem o nível mais detalhado = subtotal
            continue
        m = mes_pivot(lab[pa] if pa is not None else None, lab[pm] if pm is not None else None,
                      lab[pdt] if pdt is not None else None)
        if not m:
            ign += 1
            continue
        base = [m, empresa,
                (lab[pproj] if pproj is not None else None) or "Sem projeto",
                (lab[pdep] if pdep is not None else None) or "Sem departamento"]
        cat = (lab[pcat] if pcat is not None else None) or "Sem categoria"
        for col, t in ((cr, "Receita"), (cp, "Despesa")):
            v = num(r[col]) if col is not None and col < len(r) else None
            if v:
                out.append(base + [t, cat, f"{abs(v):.2f}", ""])
    return out, ign


def preenche(row, largura):
    out, atual = [], ""
    for j in range(largura):
        c = row[j] if j < len(row) else None
        if c not in (None, ""):
            atual = str(c)
        out.append(atual)
    return out

VAZIOS = ("", "n d", "nd", "none")

def le_pivot_meses(rows, empresa):
    """Tabela dinâmica com os meses nas COLUNAS (linhas de cabeçalho com ano e mês acima de
    'Soma de Valor da Conta') e Tipo/Grupo/Categoria/Departamento/Projeto/Situação nas linhas.
    Usa só 'Soma de Valor da Conta' de cada mês; ignora a coluna 'Totais' e a linha 'Total geral'."""
    sub = next(i for i, r in enumerate(rows[:40]) if any("soma de valor da conta" in norm(c) for c in r))
    largura = max(len(r) for r in rows[max(0, sub - 4):sub + 1])
    cima = [preenche(rows[i], largura) for i in range(max(0, sub - 4), sub)]
    subn = [norm(rows[sub][j]) if j < len(rows[sub]) else "" for j in range(largura)]
    meses = {}
    for j in range(largura):
        if subn[j] != "soma de valor da conta":
            continue
        ano = next((int(c) for r in cima for c in [r[j].strip()] if re.fullmatch(r"\d{4}", c)), None)
        m = next((MESES[norm(r[j])[:3]] for r in cima if norm(r[j])[:3] in MESES), None)
        if ano and m:
            meses[j] = f"{ano:04d}-{m:02d}"
    if not meses:
        sys.exit("Não achei ano e mês acima das colunas 'Soma de Valor da Conta'. Coloque 'Data de Emissão.Ano' e '.Mês' "
                 "como colunas (ou como linhas).")
    primeira = min(j for j in range(largura) if subn[j].startswith("soma de"))
    nomes = subn[:primeira]
    def papel(*ks):
        return next((j for j, n in enumerate(nomes) if any(n.startswith(k) for k in ks)), None)
    pt, pcat, pdep, pproj, psit, pgr = (papel("tipo"), papel("categoria"), papel("departamento", "centro de custo"),
                                        papel("projeto"), papel("situacao"), papel("grupo"))
    print("Campos de linha:", nomes, "| meses:", sorted(set(meses.values())), file=sys.stderr)
    if pt is None:
        sys.exit("Falta o campo 'Tipo' (Contas a Pagar / Contas a Receber) nas linhas da tabela.")
    out, ign, ultimo = [], 0, [None] * primeira
    for r in rows[sub + 1:]:
        lab = [r[j] if j < len(r) else None for j in range(primeira)]
        if any("total" in norm(c) for c in lab) or not any(c not in (None, "") for c in r):
            ign += 1
            continue
        mudou = next((j for j, c in enumerate(lab) if c not in (None, "")), primeira)
        lab = [ultimo[j] if j < mudou and lab[j] in (None, "") else lab[j] for j in range(primeira)]
        ultimo = lab
        if psit is not None and norm(lab[psit]).startswith("cancel"):
            ign += 1
            continue
        t = norm(lab[pt])
        t = "Receita" if "receber" in t else ("Despesa" if "pagar" in t else None)
        if t is None:
            ign += 1
            continue
        txt = lambda j, pad: pad if j is None or norm(lab[j]) in VAZIOS else str(lab[j])
        base_proj, base_dep, cat = txt(pproj, "Sem projeto"), txt(pdep, "Sem departamento"), txt(pcat, "Sem categoria")
        for j, m in meses.items():
            v = num(r[j]) if j < len(r) else None
            if v:
                out.append([m, empresa, base_proj, base_dep, t, cat, f"{abs(v):.2f}", txt(pgr, "")])
    return out, ign

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("arquivo")
    ap.add_argument("--empresa", default="Empresa")
    ap.add_argument("--saida", default="lancamentos.csv")
    ap.add_argument("--data", default="emissao", choices=["emissao", "vencimento", "pagamento"],
                    help="qual data define o mês (padrão: emissão = competência aproximada)")
    a = ap.parse_args()
    brutas = le_brutas(a.arquivo)
    if any("soma de valor da conta" in norm(c) for r in brutas[:40] for c in r):
        grupos = any(norm(c) in ("contas a receber", "contas a pagar") for r in brutas[:40] for c in r)
        out, ignoradas = (le_pivot if grupos else le_pivot_meses)(brutas, a.empresa)
        return grava(a.saida, out, ignoradas)
    head, linhas = acha_cabecalho(brutas)
    col = {c: acha(head, c) for c in ALIASES}
    if col["valor"] is None or col[a.data] is None:
        sys.exit(f"Faltam colunas obrigatórias (valor, {a.data}). Cabeçalhos: {head}")
    print("Colunas reconhecidas:", {k: head[v] for k, v in col.items() if v is not None}, file=sys.stderr)
    out, ignoradas = [], 0
    for r in linhas:
        g = lambda c: (r[col[c]] if col[c] is not None and col[c] < len(r) else None)
        v, m = num(g("valor")), mes(g(a.data))
        if v is None or m is None or norm(g("situacao")).startswith("cancel"):
            ignoradas += 1
            continue
        out.append([m, g("empresa") or a.empresa, g("projeto") or "Sem projeto",
                    g("departamento") or "Sem departamento", tipo(g("natureza"), v),
                    g("categoria") or "Sem categoria", f"{abs(v):.2f}", ""])
    grava(a.saida, out, ignoradas)

def grava(saida, out, ignoradas):
    with open(saida, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["mes", "empresa", "projeto", "centro_custo", "tipo", "categoria", "valor", "grupo"])
        w.writerows(out)
    print(f"{len(out)} lançamentos gravados em {saida}; {ignoradas} linhas ignoradas (totais, vazias, sem data ou canceladas).",
          file=sys.stderr)

if __name__ == "__main__":
    main()
