"""Run against the public demo with native macOS Safari and Remote Automation."""

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.safari.service import Service
from selenium.webdriver.support.ui import WebDriverWait


with webdriver.Safari(service=Service("/usr/bin/safaridriver")) as driver:
    print("Safari", driver.capabilities["browserVersion"])
    driver.maximize_window()
    driver.get("https://routecast-web-rho.vercel.app/")
    wait = WebDriverWait(driver, 35)

    def elements(selector):
        return driver.find_elements(By.CSS_SELECTOR, selector)

    wait.until(lambda _: elements(".example"))[0].click()
    wait.until(lambda _: len(elements(".card")) == 3)
    wait.until(lambda _: elements('[aria-label="Forecast hour"]'))
    print("Three routes and forecast available")
    wait.until(lambda _: elements("[data-map-error], .maplibregl-canvas, .leaflet-container"))
    if elements(".leaflet-container"):
        wait.until(lambda _: elements(".leaflet-tile-loaded") and elements(".checkpoint"))
        print("Safari rendered 2D tiles and route checkpoints")
        assert not elements(".maplibregl-canvas")
    else:
        assert not elements("[data-map-error]"), elements("[data-map-error]")[0].text
        assert len(elements(".maplibregl-canvas")) == 1
        version = driver.execute_script("""
            const canvas = document.querySelector('.maplibregl-canvas');
            const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
            if (!gl || gl.isContextLost()) return null;
            const draw = gl.drawElements;
            gl.drawElements = function(...args) {
                draw.apply(this, args);
                window.mapDrewGeometry = true;
                gl.drawElements = draw;
            };
            return gl.getParameter(gl.VERSION);
        """)
        assert version
        elements('[aria-label="Zoom in"]')[0].click()
        wait.until(lambda _: driver.execute_script("return !!window.mapDrewGeometry"))
        print("Safari map rendered", version)
        elements('[aria-label="Fit routes"]')[0].click()
        assert not elements("[data-map-error]")
    elements("article .stops summary")[0].click()
    elements("details button")[0].click()
    wait.until(lambda _: elements('[aria-label="Checkpoint details"]'))
    print("Checkpoint details opened")
