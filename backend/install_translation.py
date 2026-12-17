import argostranslate.package

FROM = "ms"
TO = "en"

packages = argostranslate.package.get_available_packages()

model = next(
    (
        p for p in packages
        if p.from_code == FROM and p.to_code == TO
    ),
    None
)

if model is None:
    raise RuntimeError("Malay-to-English model not found")

print("Downloading Malay-to-English model...")
download_path = model.download()

print("Installing model...")
argostranslate.package.install_from_path(download_path)

print("Model installed successfully!")
