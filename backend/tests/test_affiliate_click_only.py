"""PACK's affiliate rule: an affiliate link is made only when a shopper taps "View".

These checks read the code itself, so they hold for every catalog provider:
- `click_url` (the only thing that builds an affiliate link) is called only inside the
  /shop/go redirect, which runs when a shopper opens a pick.
- The picks list hands the browser PACK's own /shop/go link, never a product or
  affiliate URL.
"""

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "app"


def _calls_to(attr: str, tree: ast.AST):
    """(function name, call) for every call to `<something>.attr(...)` in a module."""
    found = []
    for fn in ast.walk(tree):
        if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for node in ast.walk(fn):
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == attr:
                    found.append((fn.name, node))
    return found


def test_affiliate_links_are_only_made_in_the_click_redirect():
    for path in ROOT.rglob("*.py"):
        if path.name == "catalog.py":  # where click_url is defined, not called
            continue
        for fn_name, _ in _calls_to("click_url", ast.parse(path.read_text())):
            assert (path.name, fn_name) == ("shop.py", "go_to_pick"), \
                f"{path.relative_to(ROOT)}:{fn_name} builds an affiliate link outside the click redirect"


def test_picks_send_the_browser_to_packs_redirect():
    tree = ast.parse((ROOT / "api" / "routes" / "shop.py").read_text())
    picks_fn = next(f for f in ast.walk(tree) if isinstance(f, ast.AsyncFunctionDef) and f.name == "get_picks")
    url_values = [
        v for node in ast.walk(picks_fn) if isinstance(node, ast.Dict)
        for k, v in zip(node.keys, node.values) if isinstance(k, ast.Constant) and k.value == "url"
    ]
    assert url_values, "get_picks no longer returns a url"
    for value in url_values:
        assert isinstance(value, ast.Call) and getattr(value.func, "id", "") == "_go_url", \
            "picks must link to PACK's /shop/go redirect, not straight to a product"
