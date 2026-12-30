"""Wysyłka pliku na telefon: poczta użytkownika przez SMTP. Hasło aplikacji szyfruje Windows (DPAPI) na koncie użytkownika; poza Windows nie jest zapisywane."""
import base64
import smtplib
import ssl
import sys
from email.message import EmailMessage

SERWERY = {"gmail.com": ("smtp.gmail.com", 587), "icloud.com": ("smtp.mail.me.com", 587), "me.com": ("smtp.mail.me.com", 587), "wp.pl": ("smtp.wp.pl", 465), "o2.pl": ("poczta.o2.pl", 465),
           "onet.pl": ("smtp.poczta.onet.pl", 465), "interia.pl": ("poczta.interia.pl", 465)}


def _dpapi(dane, szyfruj):
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("n", wintypes.DWORD), ("p", ctypes.POINTER(ctypes.c_char))]
    buf = ctypes.create_string_buffer(dane, len(dane))
    we, wy = Blob(len(dane), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), Blob()
    f = ctypes.windll.crypt32.CryptProtectData if szyfruj else ctypes.windll.crypt32.CryptUnprotectData
    if not f(ctypes.byref(we), None, None, None, None, 0, ctypes.byref(wy)):
        raise OSError("Windows nie zaszyfrował hasła")
    try:
        return ctypes.string_at(wy.p, wy.n)
    finally:
        ctypes.windll.kernel32.LocalFree(wy.p)


def ukryj(haslo):
    """Hasło -> tekst do zapisania w ustawieniach; "" poza Windows."""
    return base64.b64encode(_dpapi(haslo.encode(), True)).decode() if sys.platform == "win32" else ""


def odkryj(tekst):
    try:
        return _dpapi(base64.b64decode(tekst), False).decode() if tekst and sys.platform == "win32" else ""
    except Exception:
        return ""   # plik z innego komputera albo konta


def serwer(nadawca, wlasny=""):
    """(adres, port) z pola użytkownika „host:port” albo z domeny nadawcy."""
    if wlasny:
        h, _, p = wlasny.partition(":")
        return h.strip(), int(p) if p.strip().isdigit() else 587
    s = SERWERY.get(nadawca.rpartition("@")[2].lower())
    if not s:
        raise ValueError("Nie znam serwera tej poczty. Wpisz go w ustawieniach, np. smtp.firma.pl:587.")
    return s


def wyslij(nadawca, haslo, do, temat, tresc, plik, nazwa, wlasny=""):
    h, p = serwer(nadawca, wlasny)
    m = EmailMessage()
    m["From"], m["To"], m["Subject"] = nadawca, do, temat
    m.set_content(tresc)
    m.add_attachment(plik, maintype="text", subtype="html", filename=nazwa, params={"charset": "utf-8"})
    ctx = ssl.create_default_context()
    try:
        with (smtplib.SMTP_SSL(h, p, timeout=30, context=ctx) if p == 465 else smtplib.SMTP(h, p, timeout=30)) as s:
            if p != 465:
                s.starttls(context=ctx)
            s.login(nadawca, haslo.replace(" ", "") if "gmail" in h else haslo)
            s.send_message(m)
    except smtplib.SMTPAuthenticationError:
        raise ValueError("Poczta odrzuciła hasło. Gmail i iCloud wymagają osobnego „hasła do aplikacji”, a nie zwykłego hasła.") from None
    except (OSError, smtplib.SMTPException) as e:
        raise ValueError(f"Nie udało się wysłać wiadomości ({h}): {e}") from None
