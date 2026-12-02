# Pre-War Italy on Harmonized Municipal Boundaries (1921–1950)

Zero-backend **Observable-style Editorial Data Monograph** presenting the harmonized 1921, 1927, and 1929 Italian census covariates across four administrative regimes (`1921`, `1927`, `1929/31`, and `01/01/1950`), backed by live ISTAT SITUAS verification links, downloadable `.csv` datasets, and **190 OCR-cropped primary archival PDFs** (`164.93 MB` total — `91.3%` smaller than the `1,896 MB` original scans).

## Monograph Chapters & Routes
- **I · Overview** (`#/` or `#/overview`) — Executive briefing, 1922–1949 ISTAT reform-wave chart, OCR coverage gains, regional compression chart, and canonical case studies.
- **II · Municipal Atlas** (`#/atlas`, `#/y/<1921|1927|1929>`, `#/comune/<code>`) — Step-by-step `Italy → Region → Province → Municipality` explorer with bi-directional boundary-year switching and side-by-side cropped scan viewer.
- **III · Cross-walk Vectors** (`#/crosswalk`) — Panoramic 4-column Provincial Sankey (Macro) and Municipal Lineage Vectors (Micro) with `.svg` and `.csv` export.
- **IV · Methodology & Codebook** (`#/methodology`) — Sub-page OCR architecture, mathematical harmonization equations, double-entry validation scores, and searchable 32-column variable dictionary.
- **V · OCR Pipeline** (`#/pipeline`) — The eleven pipeline stages, source scans as received, page selection, cropping and rule whitening (with before/after figures for each census), the Apple Vision OCR engine and its parameters, every correction made after OCR (including those made with AI coding agents), the published archive, and what a second run needs.

## Rebuilding the Chapter V content
Chapter V reads its figures from `img/pipeline/` and its numbers from the `pipeline` block of `data/monograph_data.js`. From the project root:
```bash
.venv/bin/python -B pipeline/build_pipeline_figures.py
```
```bash
.venv/bin/python -B pipeline/build_monograph_data.py
```
The second script checks every quoted parameter (render dpi, Vision settings, crop windows, archive thresholds) against the pipeline scripts and stops if one has changed.

## 1. Open Offline Locally
- Double-click `index.html` directly in Finder (`file://` works out of the box, including CSV downloads via the embedded gzipped bundle), **or**
- Serve locally over HTTP for embedded in-browser PDF split-view previews:
  ```bash
  python3 -m http.server 8765 --directory /Users/ale/Desktop/OCR/share_app
  ```
  Then open `http://127.0.0.1:8765/` in Safari, Chrome, or Firefox.

## 2. Publish to a Free Live Link for Your Professor (GitHub Pages)
Every file in `share_app/` is under **30 MB** (largest PDF is **4.44 MB**; total folder is **~195 MB**), well within free GitHub Pages limits (100 MB/file, 1 GB/repo):

```bash
cd /Users/ale/Desktop/OCR/share_app
git init
git add .
git commit -m "Publish Pre-War Italian Municipal Monograph & Atlas (1921-1950)"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<REPO_NAME>.git
git push -u origin main
```
In GitHub → **Settings → Pages**, set **Source** to `Deploy from a branch` → `main` / `/ (root)` and share the generated `https://<YOUR_USERNAME>.github.io/<REPO_NAME>/` link with your professor.
