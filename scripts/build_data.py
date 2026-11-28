#!/usr/bin/env python3
"""Build data/boxers.json (+ copy portraits/flags/logos) for the roster builder.

Reads the Fight Night League data READ-ONLY (never writes there):
  $FNF_ROOT/site/league.json      fighters, ELO, tiers, game ratings
  $FNF_ROOT/fighter_info.json     heights
  $FNF_ROOT/pro_records.json      real pro records
  $FNF_ROOT/portraits, flags, logos (+ portraits/CREDITS.txt)
and this project's own data/extras.json + data/styles.json.

League fighters come first (strongest first), then extras.json fills up to its
`target`. Everything is data-driven: rename, add or drop boxers in the league
and rerun. Missing files degrade to fewer facts, never a crash.

    python3 scripts/build_data.py            # FNF_ROOT defaults to ~/.local/share/fnf-tournament
"""
import json, os, re, shutil, sys, unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
ROOT = Path(os.environ.get("FNF_ROOT", Path.home() / ".local/share/fnf-tournament"))
OUT = HERE / "data" / "boxers.json"
ASSETS = HERE / "assets"

DIVISIONS = [  # light to heavy; code, label, weight limit
    ("FLW", "Flyweight", "112 lb"), ("BW", "Bantamweight", "118 lb"), ("FW", "Featherweight", "126 lb"),
    ("SFW", "Super Featherweight", "130 lb"), ("LW", "Lightweight", "135 lb"), ("LWW", "Light Welterweight", "140 lb"),
    ("WW", "Welterweight", "147 lb"), ("LMW", "Light Middleweight", "154 lb"), ("MW", "Middleweight", "160 lb"),
    ("SMW", "Super Middleweight", "168 lb"), ("LHW", "Light Heavyweight", "175 lb"), ("CW", "Cruiserweight", "200 lb"),
    ("HW", "Heavyweight", "200+ lb"),
]
DIV = {c: (i, l, w) for i, (c, l, w) in enumerate(DIVISIONS)}


def load(p, default=None):
    try:
        with open(p, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError) as e:
        print(f"warn: {p}: {e}", file=sys.stderr)
        return default


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower().strip()


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", fold(s)).strip("-")


def derive_style(r):
    pow_, dfn, tec = r.get("pow", 5), r.get("dfn", 5), r.get("tec", 5)
    if pow_ >= 9 and tec <= 6:
        return "Slugger"
    if dfn >= 9 and tec >= 8 and pow_ <= 8:
        return "Counter-Puncher"
    if tec >= 8 and dfn >= 8 and pow_ <= 7:
        return "Out-Boxer"
    if pow_ >= 8 and tec >= 7:
        return "Boxer-Puncher"
    if pow_ >= 7 and dfn <= 6:
        return "Swarmer"
    return "Boxer-Puncher"


def parse_credits(text):
    """filename -> one-line credit, for files credited individually."""
    out, lines = {}, text.splitlines()
    for i, ln in enumerate(lines):
        m = re.match(r"^([a-z0-9.-]+\.(?:jpg|jpeg|png|webp)) - (.+)$", ln.strip())
        if m:
            url = lines[i + 1].strip() if i + 1 < len(lines) and lines[i + 1].startswith("  http") else ""
            out[m.group(1)] = {"text": m.group(2), "url": url.split(" ")[0] if url else ""}
    # grouped lines ("Lead images of each fighter's English Wikipedia article ...:" then "a, b, c")
    group = None
    for ln in lines:
        s = ln.strip()
        if s.endswith(":") and not re.match(r"^[a-z0-9.-]+\.(jpg|png)", s):
            group = s.rstrip(":")
        elif group and re.fullmatch(r"[a-z0-9-]+(, [a-z0-9-]+)*", s):
            for stem in s.split(", "):
                out.setdefault(stem + ".jpg", {"text": group, "url": ""})
        elif s:
            group = None if not s.startswith("http") else group
    return out


def copy_asset(src, sub):
    if not src or not Path(src).is_file():
        return None
    dst = ASSETS / sub / Path(src).name
    dst.parent.mkdir(parents=True, exist_ok=True)
    if not dst.exists() or dst.stat().st_mtime < Path(src).stat().st_mtime or dst.stat().st_size != Path(src).stat().st_size:
        shutil.copy2(src, dst)
    return f"assets/{sub}/{dst.name}"


def main():
    league = load(ROOT / "site" / "league.json", {}) or {}
    info = (load(ROOT / "fighter_info.json", {}) or {}).get("fighters", {})
    info = {fold(k): v for k, v in info.items()}
    pro = {fold(k): v for k, v in ((load(ROOT / "pro_records.json", {}) or {}).get("records", {})).items()}
    extras = load(HERE / "data" / "extras.json", {"boxers": []})
    styles = load(HERE / "data" / "styles.json", {"classes": {}, "fighters": {}})
    style_of = {fold(k): v for k, v in styles.get("fighters", {}).items()}
    credits_txt = ROOT / "portraits" / "CREDITS.txt"
    credits = parse_credits(credits_txt.read_text(encoding="utf-8")) if credits_txt.is_file() else {}
    target = int(extras.get("target", 100))
    teams = league.get("teams", {})

    boxers, seen = [], set()

    def add(name, division, country, image_file, ratings, lg, src, estimated):
        key = fold(name)
        if key in seen:
            return
        seen.add(key)
        if division not in DIV:
            print(f"warn: {name}: unknown division {division!r}, using HW", file=sys.stderr)
            division = "HW"
        img = copy_asset(ROOT / "portraits" / image_file, "portraits") if image_file else None
        style = style_of.get(key)
        if style not in styles.get("classes", {}):
            style = derive_style(ratings or {})
        b = {
            "id": slug(name), "name": name, "division": division, "divisionLabel": DIV[division][1],
            "weight": DIV[division][2], "divisionOrder": DIV[division][0],
            "country": (country or "").lower() or None,
            "flag": copy_asset(ROOT / "flags" / f"{(country or '').lower()}.svg", "flags") if country else None,
            "image": img, "credit": credits.get(image_file) if img else None,
            "style": style, "ratings": ratings or {}, "estimated": bool(estimated), "source": src,
            "heightCm": (info.get(key) or {}).get("height_cm"), "pro": pro.get(key), "league": lg,
        }
        boxers.append(b)

    fighters = sorted(league.get("fighters", []), key=lambda f: (f.get("rank") or 9999, -(f.get("elo") or 0)))
    for f in fighters:
        t = teams.get(f.get("team")) or {}
        lg = {k: f.get(k) for k in ("elo", "rank", "wins", "losses", "fights", "kos", "ko_pct", "kod", "form",
                                     "tier", "subtier", "tier_name", "streak", "p4p", "provisional", "peak")}
        lg["team"] = f.get("team")
        lg["teamName"] = t.get("name") or (f.get("team") or "").title() or None
        lg["teamLogo"] = copy_asset(ROOT / "logos" / f"{f.get('team')}.png", "logos") if f.get("team") else None
        add(f["name"], f.get("division") or "HW", f.get("country"), os.path.basename(f.get("image") or "") or None,
            f.get("ratings"), lg, "League", False)
        if len(boxers) >= target:
            break
    for e in extras.get("boxers", []):
        if len(boxers) >= target:
            break
        add(e["name"], e.get("division", "HW"), e.get("country"), e.get("image"), e.get("ratings"), None,
            e.get("source", "Extra"), e.get("estimated", True))

    if len(boxers) < target:
        print(f"warn: only {len(boxers)} boxers (target {target}); add more to data/extras.json", file=sys.stderr)
    ids = [b["id"] for b in boxers]
    assert len(ids) == len(set(ids)), "duplicate boxer ids"

    if credits_txt.is_file():
        copy_asset(credits_txt, "portraits")
    out = {
        "generated_at": league.get("generated_at"),
        "source": "Fight Night League snapshot + data/extras.json",
        "divisions": [{"code": c, "label": l, "weight": w} for c, l, w in DIVISIONS if any(b["division"] == c for b in boxers)],
        "styles": styles.get("classes", {}),
        "teams": {k: {"name": v.get("name"), "logo": f"assets/logos/{k}.png" if (ASSETS / "logos" / f"{k}.png").exists() else None}
                  for k, v in teams.items()},
        "boxers": boxers,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {OUT.relative_to(HERE)}: {len(boxers)} boxers, {sum(1 for b in boxers if b['image'])} with portraits")


if __name__ == "__main__":
    main()
