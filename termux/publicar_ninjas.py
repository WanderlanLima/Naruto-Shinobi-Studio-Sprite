#!/usr/bin/env python3
"""
Publica ninjas nos releases do repositório do jogo (uso no Termux).

Destinos:
  dev       -> release "ninjas-dev", lido só pelo app Shinobi DEV (padrão)
  producao  -> release "ninjas", lido pelo app principal
Publique primeiro em dev, teste no Shinobi DEV e só depois em produção.

Cada ninja é uma pasta completa exportada pelo Studio, guardada como <id>_completo.zip.
O zip é enviado como está. A miniatura sai de artes/08_avatar_*.png dentro do zip.
Depois o manifest.json do release é atualizado com o novo ninja.

Ordem de envio (igual ao Studio): zip novo -> miniatura -> manifesto -> limpeza dos antigos.
O jogo só lê o manifesto, então ele nunca aponta para um arquivo que ainda não existe.

Uso:
  python3 publicar_ninjas.py                       # lista os zips da pasta e pergunta quais enviar
  python3 publicar_ninjas.py vdfno_100304_completo.zip vdfno_100311_completo.zip
  python3 publicar_ninjas.py --todos               # envia todos os *_completo.zip da pasta
  python3 publicar_ninjas.py --simular ...         # mostra o que faria, sem enviar nada
  python3 publicar_ninjas.py --destino producao ... # envia para o app principal (pede confirmação)

Token: arquivo ~/.config/shinobi/github_token (token com permissão de escrita em Contents),
ou variável de ambiente GITHUB_TOKEN. O token nunca fica neste arquivo.
Dependências no Termux: pkg install python curl
Apenas biblioteca padrão do Python e o curl.
"""

import argparse
import datetime as dt
import hashlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

REPO = "WanderlanLima/Shinobi"
DESTINOS = {
    "dev": {
        "tag": "ninjas-dev",
        "nome": "Ninjas do jogo (DEV)",
        "descricao": "Ninjas em teste. Lido só pelo app Shinobi DEV; o app principal não usa este release.",
        "prerelease": True,
    },
    "producao": {
        "tag": "ninjas",
        "nome": "Ninjas do jogo",
        "descricao": "Catálogo de ninjas publicado pelo Studio. Os arquivos são baixados automaticamente pelo jogo.",
        "prerelease": False,
    },
}
TAG_PRODUCAO = DESTINOS["producao"]["tag"]
API = "https://api.github.com"
UPLOADS = "https://uploads.github.com"
API_VERSION = "2022-11-28"
MANIFEST = "manifest.json"
TOKEN_FILE = Path.home() / ".config" / "shinobi" / "github_token"
MIN_SUFFIX = "_completo.zip"


class Falha(Exception):
    pass


def ler_token() -> str:
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if not token and TOKEN_FILE.exists():
        token = TOKEN_FILE.read_text(encoding="utf-8").strip()
    if not token:
        raise Falha(
            f"Token não encontrado. Crie o arquivo {TOKEN_FILE} com o token do GitHub "
            "ou defina GITHUB_TOKEN."
        )
    return token


def cabecalhos(token: str, extra: dict | None = None) -> dict:
    base = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": API_VERSION,
        "User-Agent": "shinobi-publicar-ninjas",
    }
    if extra:
        base.update(extra)
    return base


def api(token: str, metodo: str, caminho: str, corpo: dict | None = None):
    dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
    req = urllib.request.Request(
        API + caminho,
        data=dados,
        method=metodo,
        headers=cabecalhos(token, {"Content-Type": "application/json"} if dados else None),
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            conteudo = resp.read()
            return json.loads(conteudo) if conteudo else None
    except urllib.error.HTTPError as err:
        if err.code == 404 and metodo == "GET":
            return None
        detalhe = err.read().decode("utf-8", "replace")
        raise Falha(f"GitHub respondeu HTTP {err.code} em {metodo} {caminho}: {detalhe[:300]}")


def baixar_asset(token: str, asset: dict) -> bytes:
    req = urllib.request.Request(
        asset["url"], headers=cabecalhos(token, {"Accept": "application/octet-stream"})
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def obter_release(token: str, destino: dict, simular: bool = False) -> dict | None:
    tag = destino["tag"]
    rel = api(token, "GET", f"/repos/{REPO}/releases/tags/{tag}")
    if rel is None and simular:
        print(f"Release '{tag}' não existe; seria criado no envio de verdade.")
        return None
    if rel is None:
        print(f"Release '{tag}' não existe. Criando...")
        rel = api(
            token,
            "POST",
            f"/repos/{REPO}/releases",
            {
                "tag_name": tag,
                "name": destino["nome"],
                "body": destino["descricao"],
                "draft": False,
                # Pré-release nunca vira "latest": o atualizador do app principal não a enxerga.
                "prerelease": destino["prerelease"],
                "make_latest": "false",
            },
        )
    return rel


def versoes_producao(token: str) -> dict:
    """Versão de cada ninja em produção. Usada para a numeração do dev seguir em frente."""
    rel = api(token, "GET", f"/repos/{REPO}/releases/tags/{TAG_PRODUCAO}")
    if rel is None:
        return {}
    asset = achar(listar_assets(token, rel["id"]), MANIFEST)
    if not asset:
        return {}
    dados = json.loads(baixar_asset(token, asset))
    return {n["id"]: int(n.get("version", 0)) for n in dados.get("ninjas", []) if n.get("id")}


def listar_assets(token: str, release_id: int) -> list:
    assets, pagina = [], 1
    while True:
        lote = api(token, "GET", f"/repos/{REPO}/releases/{release_id}/assets?per_page=100&page={pagina}") or []
        assets.extend(lote)
        if len(lote) < 100:
            return assets
        pagina += 1


def apagar_asset(token: str, asset: dict) -> None:
    api(token, "DELETE", f"/repos/{REPO}/releases/assets/{asset['id']}")


def achar(assets: list, nome: str) -> dict | None:
    return next((a for a in assets if a["name"] == nome), None)


def enviar_arquivo(token: str, release_id: int, nome: str, caminho: Path, tipo: str) -> None:
    """Upload por curl em streaming (zip de até centenas de MB não entra na memória)."""
    url = f"{UPLOADS}/repos/{REPO}/releases/{release_id}/assets?name={nome}"
    cmd = [
        "curl", "-sS", "--fail-with-body", "-X", "POST", url,
        "-H", f"Authorization: Bearer {token}",
        "-H", "Accept: application/vnd.github+json",
        "-H", f"X-GitHub-Api-Version: {API_VERSION}",
        "-H", f"Content-Type: {tipo}",
        "--data-binary", f"@{caminho}",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise Falha(f"Falha ao enviar {nome}: {proc.stderr.strip() or proc.stdout.strip()[:300]}")
    try:
        resposta = json.loads(proc.stdout)
    except json.JSONDecodeError:
        raise Falha(f"Resposta inesperada do GitHub para {nome}.")
    if "id" not in resposta:
        raise Falha(f"GitHub recusou {nome}: {resposta.get('message', 'sem detalhes')}")


def sha256_arquivo(caminho: Path) -> str:
    h = hashlib.sha256()
    with caminho.open("rb") as f:
        for bloco in iter(lambda: f.read(1024 * 1024), b""):
            h.update(bloco)
    return h.hexdigest()


def ler_ninja(caminho: Path, pasta_extracao: Path) -> dict:
    """Lê id, nome e miniatura do zip sem descompactar a pasta toda."""
    with zipfile.ZipFile(caminho) as z:
        nomes = z.namelist()
        raizes = {n.split("/")[0] for n in nomes if "/" in n}
        if len(raizes) != 1:
            raise Falha("o zip precisa ter uma única pasta raiz com o id do ninja.")
        ninja_id = raizes.pop()
        instrucoes = f"{ninja_id}/animacoes_instrucoes.json"
        if instrucoes not in nomes:
            raise Falha(f"{instrucoes} não existe no zip. Exporte o ninja com a exportação completa.")
        dados = json.loads(z.read(instrucoes))
        nome = (dados.get("displayName") or ninja_id).strip()
        # elemento e função, para o equilíbrio automático do jogo
        combate = {}
        arquivo_combate = f"{ninja_id}/combate_e_habilidades.json"
        if arquivo_combate in nomes:
            try:
                combate = json.loads(z.read(arquivo_combate))
            except json.JSONDecodeError:
                combate = {}
        perfil = combate.get("combatProfile") if isinstance(combate.get("combatProfile"), dict) else {}
        natureza = combate.get("nature") or combate.get("natureLabel") or perfil.get("nature") or perfil.get("natureLabel")
        funcao = combate.get("combatRole") or perfil.get("combatRole")
        imagens = sorted(
            n for n in nomes if n.startswith(f"{ninja_id}/artes/") and n.lower().endswith(".png")
        )
        if not imagens:
            raise Falha(f"nenhum PNG em {ninja_id}/artes/.")
        # prioridade: avatar (padrão), depois retrato, depois arte completa, depois qualquer PNG
        escolhida = None
        for prefixo in ("08_avatar", "03_retrato_medio", "01_arte_completa"):
            escolhida = next((n for n in imagens if n.split("/")[-1].startswith(prefixo)), None)
            if escolhida:
                break
        escolhida = escolhida or imagens[0]
        if "08_avatar" not in escolhida:
            print(f"  aviso: {ninja_id} sem 08_avatar; miniatura usada: {escolhida.split('/')[-1]}")
        pasta_extracao.mkdir(parents=True, exist_ok=True)
        miniatura = pasta_extracao / f"{ninja_id}_miniatura.png"
        miniatura.write_bytes(z.read(escolhida))
    return {"id": ninja_id, "name": nome, "zip": caminho, "miniatura": miniatura,
            "nature": natureza, "role": funcao}


def escolher_zips_interativo(pasta: Path) -> list[Path]:
    zips = sorted(p for p in pasta.iterdir() if p.name.endswith(MIN_SUFFIX))
    if not zips:
        raise Falha(f"Nenhum *{MIN_SUFFIX} encontrado em {pasta}.")
    print("Ninjas encontrados:")
    for i, z in enumerate(zips, 1):
        print(f"  {i:>2}) {z.name}  ({z.stat().st_size / 1024 / 1024:.1f} MB)")
    resposta = input("Números para enviar (ex.: 1,3), ou 'todos': ").strip().lower()
    if resposta in ("todos", "t", "all"):
        return zips
    escolhidos = []
    for parte in resposta.replace(" ", "").split(","):
        if not parte:
            continue
        if not parte.isdigit() or not (1 <= int(parte) <= len(zips)):
            raise Falha(f"Número inválido: {parte}")
        escolhidos.append(zips[int(parte) - 1])
    if not escolhidos:
        raise Falha("Nada selecionado.")
    return escolhidos


def publicar(zips: list[Path], simular: bool, destino: dict) -> None:
    token = ler_token()
    print(f"Destino: {destino['nome']} (release '{destino['tag']}')")
    pasta_tmp = Path.home() / ".cache" / "shinobi_publicar"

    ninjas = []
    for zp in zips:
        try:
            ninjas.append(ler_ninja(zp, pasta_tmp))
        except (Falha, zipfile.BadZipFile, KeyError, json.JSONDecodeError) as err:
            print(f"[PULADO] {zp.name}: {err}")

    if not ninjas:
        raise Falha("Nenhum ninja válido para enviar.")

    rel = obter_release(token, destino, simular)
    rel_id = rel["id"] if rel else None
    # Em dev, a versão continua a partir da de produção, para nunca "voltar" ao promover.
    em_producao = versoes_producao(token) if destino["tag"] != TAG_PRODUCAO else {}
    assets = listar_assets(token, rel_id) if rel_id else []
    manifesto = {"schemaVersion": 1, "generatedAt": "", "ninjas": []}
    if (manifest_asset := achar(assets, MANIFEST)):
        manifesto = json.loads(baixar_asset(token, manifest_asset))
        manifesto.setdefault("ninjas", [])
    por_id = {n["id"]: n for n in manifesto["ninjas"]}

    for ninja in ninjas:
        nid = ninja["id"]
        zp = ninja["zip"]
        sha = sha256_arquivo(zp)
        tamanho = zp.stat().st_size
        anterior = por_id.get(nid)

        if anterior and anterior.get("sha256") == sha:
            print(f"[IGUAL] {ninja['name']} ({nid}): já está no release com este conteúdo.")
            continue

        versao = max(anterior["version"] if anterior else 0, em_producao.get(nid, 0)) + 1
        arquivo = f"{nid}_v{versao}.zip"
        miniatura_nome = f"{nid}_v{versao}_miniatura.png"
        acao = "ATUALIZAR" if anterior else "NOVO"
        print(f"[{acao}] {ninja['name']} ({nid}) -> versão {versao}, {tamanho / 1024 / 1024:.1f} MB")
        if simular:
            continue

        # zip novo e miniatura primeiro: o jogo nunca vê um manifesto apontando para algo inexistente
        assets = listar_assets(token, rel_id)
        for nome in (arquivo, miniatura_nome):
            velho = achar(assets, nome)
            if velho:
                apagar_asset(token, velho)
        print(f"  enviando {arquivo} ...")
        enviar_arquivo(token, rel_id, arquivo, zp, "application/zip")
        print(f"  enviando {miniatura_nome} ...")
        enviar_arquivo(token, rel_id, miniatura_nome, ninja["miniatura"], "image/png")

        entrada = {
            "id": nid,
            "name": ninja["name"],
            "file": arquivo,
            "thumb": miniatura_nome,
            "version": versao,
            "size": tamanho,
            "sha256": sha,
            "updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        }
        for chave in ("nature", "role"):
            if ninja.get(chave):
                entrada[chave] = ninja[chave]
        por_id[nid] = entrada
        manifesto["ninjas"] = sorted(por_id.values(), key=lambda n: n["id"])
        manifesto["generatedAt"] = entrada["updatedAt"]

        # manifesto: nome único no release, então o antigo sai antes do novo entrar
        assets = listar_assets(token, rel_id)
        antigo_manifesto = achar(assets, MANIFEST)
        if antigo_manifesto:
            apagar_asset(token, antigo_manifesto)
        caminho_manifesto = pasta_tmp / MANIFEST
        caminho_manifesto.write_text(json.dumps(manifesto, ensure_ascii=False, indent=2), encoding="utf-8")
        print("  atualizando manifest.json ...")
        enviar_arquivo(token, rel_id, MANIFEST, caminho_manifesto, "application/json")

        # limpeza: zip e miniatura da versão anterior
        if anterior:
            assets = listar_assets(token, rel_id)
            for nome in (anterior.get("file"), anterior.get("thumb")):
                if nome and nome != arquivo and nome != miniatura_nome:
                    velho = achar(assets, nome)
                    if velho:
                        apagar_asset(token, velho)
        print(f"  OK: {ninja['name']} publicado.")

    print("Concluído." if not simular else "Simulação concluída (nada foi enviado).")


def main() -> int:
    parser = argparse.ArgumentParser(description="Publica ninjas no release do jogo.")
    parser.add_argument("zips", nargs="*", type=Path, help="zips *_completo.zip dos ninjas")
    parser.add_argument("--todos", action="store_true", help="envia todos os *_completo.zip da pasta")
    parser.add_argument("--simular", action="store_true", help="mostra o que faria, sem enviar")
    parser.add_argument(
        "--destino",
        choices=sorted(DESTINOS),
        default="dev",
        help="dev (padrão): só o app Shinobi DEV vê; producao: o app principal vê",
    )
    args = parser.parse_args()
    destino = DESTINOS[args.destino]

    try:
        if args.zips:
            zips = [p.resolve() for p in args.zips]
        elif args.todos:
            zips = sorted(p.resolve() for p in Path.cwd().iterdir() if p.name.endswith(MIN_SUFFIX))
        else:
            zips = escolher_zips_interativo(Path.cwd())
        if args.destino == "producao" and not args.simular:
            resposta = input("Enviar para PRODUÇÃO (todos os jogadores)? Digite 'sim': ").strip().lower()
            if resposta != "sim":
                print("Cancelado. Nada foi enviado.")
                return 1
        publicar(zips, args.simular, destino)
        return 0
    except KeyboardInterrupt:
        print("\nInterrompido. O que já foi enviado continua no release; rode de novo para o resto.")
        return 130
    except Falha as err:
        print(f"Erro: {err}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
