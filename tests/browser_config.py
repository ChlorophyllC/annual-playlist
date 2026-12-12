"""Run the normal checks in Google Chrome. Keep other engines opt-in."""
import os


def browsers(playwright):
    for name in os.environ.get("PLAYLIST_BROWSERS", "chrome").split(","):
        name = name.strip()
        if name == "chrome":
            browser = playwright.chromium.launch(channel="chrome")
        elif name in ("chromium", "webkit"):
            browser = getattr(playwright, name).launch()
        else:
            raise ValueError(f"Unknown PLAYLIST_BROWSERS target: {name}")
        try:
            yield name, browser
        finally:
            browser.close()
