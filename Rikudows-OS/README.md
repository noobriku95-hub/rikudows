# Rikudows OS

Rikudows est un système d'exploitation complet : il démarre tout seul, sans Windows.
Sous le capot, c'est une base Linux (Debian 13), comme SteamOS, avec :

- le bureau **Rikudows** (fenêtres, menu Démarrer, Explorateur, Terminal, Paramètres…) ;
- **RikuWeb**, un vrai navigateur (moteur Chromium) avec onglets et le moteur de recherche **RikuFind** ;
- **Wine** pour lancer les programmes Windows (`.exe`, `.msi`) d'un double-clic ;
- Wi-Fi, son, résolution d'écran dans les Paramètres ;
- un **installeur** pour copier Rikudows sur un disque.

## 1. Fabriquer l'image ISO

### Option A — avec GitHub (recommandé, rien à installer)

1. Crée un dépôt sur GitHub (public : la construction est gratuite et illimitée).
2. Envoie ce dossier dedans (avec GitHub Desktop ou `git push`) sur la branche `main`.
3. Onglet **Actions** : la construction « Construire l'ISO Rikudows » démarre (environ 30 à 60 min).
4. Une fois finie, l'ISO est dans l'onglet **Releases** : `rikudows-1.0-amd64.iso`.

Si la construction échoue, ouvre l'étape en rouge dans **Actions** et copie le message d'erreur.

### Option B — sur ton PC (WSL + Docker)

Dans Ubuntu (WSL) avec Docker installé, depuis ce dossier :

```bash
docker run --rm --privileged -v "$PWD:/w" -w /w debian:trixie bash os/build.sh
```

L'ISO arrive dans `os/out/rikudows-1.0-amd64.iso`.

## 2. Démarrer Rikudows dans VirtualBox

1. **Nouvelle machine** : nom `Rikudows`, ISO = `rikudows-1.0-amd64.iso`, type **Linux**, version **Debian (64-bit)**.
   Coche « Ignorer l'installation automatique » (Skip Unattended Installation).
2. Matériel : **4 Go** de mémoire, **2 processeurs**. Laisse **EFI désactivé**.
3. Disque dur virtuel : **30 Go**.
4. Affichage : contrôleur graphique **VMSVGA**, mémoire vidéo **128 Mo**.
5. Démarre la machine → choisis « Live system » → le bureau Rikudows s'ouvre tout seul.

À ce stade Rikudows tourne en mode « essai » : rien n'est enregistré à l'arrêt.

## 3. L'installer sur le disque virtuel

Menu Démarrer → **Installer Rikudows** → suis les étapes (langue, clavier, disque « Effacer le disque », ton nom et ton mot de passe).
À la fin, éteins, retire l'ISO (Configuration → Stockage) et redémarre : Rikudows démarre directement, et tes fichiers sont conservés.

Mot de passe de la session d'essai, si un écran le demande : `live`.

## Programmes Windows (.exe)

- Double-clic sur un `.exe` ou `.msi` → il s'ouvre avec Wine.
- Les programmes installés vont dans **Ce PC → Disque C (Windows)**.
- Commandes utiles dans le Terminal : `wine programme.exe`, `winetricks` (ajouter des composants Windows comme .NET ou DirectX), `winecfg`.
- Alt+Tab passe d'un programme Windows à l'autre ; Alt+F4 ferme.

Limites : Wine fait tourner une grande partie des programmes et jeux Windows, pas tous.
Les jeux avec anti-triche (Valorant, Fortnite…) et Roblox ne fonctionnent pas ou mal.

## Développer

- `npm install` puis `npm start` : lance le bureau Rikudows comme une application (Windows, Linux).
- `RIKU_OS=1 npm start` sous Linux : simule le mode système.
- `npm run build:win` : version application pour Windows.

Arborescence :

```
main.js, preload.js, app/   le bureau Rikudows (Electron)
os/build.sh                 construction de l'ISO (live-build)
os/config/                  paquets, démarrage automatique, Wine 32 bits, installeur
.github/workflows/iso.yml   construction automatique sur GitHub
```
