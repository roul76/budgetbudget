#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat << EOF
Usage: $(basename "$0") [OPTIONS]

Build and launch BudgetBudget on macOS using a 1.5 GB RAM-disk (~/.bbbuildrd)
with incremental main/renderer detection and unpacked app syncing (asar: false).

Options:
  -f, --full     Force a full rebuild of main, renderer, and the .app bundle
  -c, --clean    Quit BudgetBudget, unmount ~/.bbbuildrd, and free RAM
  -h, --help     Show this help message and exit
EOF
}

FORCE_FULL=false
DO_CLEAN=false

for arg in "$@"; do
  case "$arg" in
    -f|--full)
      FORCE_FULL=true
      ;;
    -c|--clean)
      DO_CLEAN=true
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown option '$arg'." >&2
      echo "Run '$(basename "$0") --help' for usage information." >&2
      exit 1
      ;;
  esac
done

# Ensure script is executed from the BudgetBudget repository root
if [ ! -f "package.json" ] || [ ! -d "main" ] || [ ! -d "src" ]; then
  echo "Error: Please run this script from the root directory of the BudgetBudget repository." >&2
  exit 1
fi

REPO_DIR="$(pwd)"
RAMDISK_DIR="${HOME}/.bbbuildrd"
RAMDISK_SECTORS=3145728  # 1.5 GB (3145728 * 512 bytes)
APP_BUNDLE="${RAMDISK_DIR}/dist/mac/BudgetBudget.app"
APP_RESOURCES="${APP_BUNDLE}/Contents/Resources"
APP_UNPACKED="${APP_RESOURCES}/app"
STAMP_FILE="${RAMDISK_DIR}/.last_build_stamp"

# Cleanup mode: unmount RAM-disk and release memory
if [ "$DO_CLEAN" = true ]; then
  echo "Stopping BudgetBudget and unmounting RAM-disk..."
  killall BudgetBudget 2>/dev/null || true
  rm -rf "${REPO_DIR}/node_modules/.cache"
  DEV=$(mount | grep " on ${RAMDISK_DIR} " | awk '{print $1}' || true)
  umount "${RAMDISK_DIR}" 2>/dev/null || true
  if [ -n "${DEV}" ]; then
    hdiutil detach "${DEV}" 2>/dev/null || hdiutil detach -force "${DEV}" 2>/dev/null || true
  fi
  rmdir "${RAMDISK_DIR}" 2>/dev/null || true
  echo "RAM-disk ${RAMDISK_DIR} removed and memory released."
  exit 0
fi

# Mount RAM-disk at ~/.bbbuildrd if not already mounted
if ! mount | grep -q " on ${RAMDISK_DIR} "; then
  echo "Creating 1.5 GB RAM-disk at ${RAMDISK_DIR}..."
  mkdir -p "${RAMDISK_DIR}"
  DISK_DEV=$(hdiutil attach -nomount "ram://${RAMDISK_SECTORS}" | tr -d '[:space:]')
  newfs_hfs -v "BudgetBuildRAM" "${DISK_DEV}" >/dev/null
  mount -t hfs -o nobrowse "${DISK_DEV}" "${RAMDISK_DIR}"
  touch "${RAMDISK_DIR}/.metadata_never_index"
fi

mkdir -p "${RAMDISK_DIR}/build" "${RAMDISK_DIR}/dist" "${RAMDISK_DIR}/cache"

# Symlink Webpack cache into RAM-disk
if [ ! -L "${REPO_DIR}/node_modules/.cache" ]; then
  rm -rf "${REPO_DIR}/node_modules/.cache"
  ln -s "${RAMDISK_DIR}/cache" "${REPO_DIR}/node_modules/.cache"
fi

# Generate electron-builder configuration with asar=false inside RAM-disk
BUILDER_CFG="${RAMDISK_DIR}/electron-builder.json"
cat << EOF > "${BUILDER_CFG}"
{
  "appId": "app.budgetbudget.budgetbudget",
  "asar": false,
  "directories": {
    "output": "${RAMDISK_DIR}/dist",
    "buildResources": "${REPO_DIR}/assets"
  },
  "files": [
    {
      "from": "${RAMDISK_DIR}/build",
      "to": "build"
    },
    "main/dist.js",
    "package.json",
    "!node_modules/**/*"
  ],
  "extraResources": [
    {
      "from": "main/scripts",
      "to": "scripts"
    }
  ],
  "mac": {
    "category": "public.app-category.finance"
  }
}
EOF

# Determine which parts need rebuilding (main vs. renderer)
NEED_MAIN=false
NEED_RENDERER=false

if [ "$FORCE_FULL" = true ] || [ ! -d "${APP_UNPACKED}" ] || [ ! -f "${STAMP_FILE}" ] || [ ! -f "main/dist.js" ]; then
  NEED_MAIN=true
  NEED_RENDERER=true
else
  # Check for files newer than the last build stamp
  if [ -n "$(find main src/shared package.json -type f -newer "${STAMP_FILE}" 2>/dev/null | head -n 1)" ]; then
    NEED_MAIN=true
  fi
  if [ -n "$(find src public craco.config.js tsconfig.json package.json -type f -newer "${STAMP_FILE}" 2>/dev/null | head -n 1)" ]; then
    NEED_RENDERER=true
  fi
fi

export GENERATE_SOURCEMAP=false
export CI=false
export DISABLE_ESLINT_PLUGIN=true
export TSC_COMPILE_ON_ERROR=true
export NODE_OPTIONS="--openssl-legacy-provider --max-old-space-size=4096"

if [ "$NEED_MAIN" = true ] && [ "$NEED_RENDERER" = true ]; then
  echo "Building main and renderer in RAM..."
  BUILD_PATH="${RAMDISK_DIR}/build" npm run build
elif [ "$NEED_MAIN" = true ]; then
  echo "Only main process changed -> running build:main..."
  npm run build:main
elif [ "$NEED_RENDERER" = true ]; then
  echo "Only renderer changed -> running build:renderer..."
  BUILD_PATH="${RAMDISK_DIR}/build" npm run build:renderer
else
  echo "No source changes detected since last build."
fi

# Package full .app skeleton on first run (or --full), otherwise sync incrementally
if [ "$FORCE_FULL" = true ] || [ ! -d "${APP_UNPACKED}" ]; then
  echo "Packaging initial .app bundle with electron-builder (asar: false)..."
  CSC_IDENTITY_AUTO_DISCOVERY=false \
  npx electron-builder --mac --x64 --dir --publish never --config "${BUILDER_CFG}"
else
  echo "Syncing updated files directly into ${APP_UNPACKED}..."
  mkdir -p "${APP_UNPACKED}/main" "${APP_RESOURCES}/scripts"
  if [ "$NEED_RENDERER" = true ]; then
    rsync -a --delete "${RAMDISK_DIR}/build/" "${APP_UNPACKED}/build/"
  fi
  if [ "$NEED_MAIN" = true ]; then
    cp "main/dist.js" "${APP_UNPACKED}/main/dist.js"
  fi
  # Rewrite main entry in unpacked package.json just like electron-builder does for react-cra
  node -e 'const fs=require("fs"); const p=JSON.parse(fs.readFileSync("package.json","utf8")); p.main="build/electron.js"; fs.writeFileSync(process.argv[1], JSON.stringify(p,null,2));' "${APP_UNPACKED}/package.json"
  rsync -a --delete "main/scripts/" "${APP_RESOURCES}/scripts/"
fi

touch "${STAMP_FILE}"

echo "Launching BudgetBudget..."
(killall BudgetBudget 2>/dev/null && sleep 0.4 || true)
open "${APP_BUNDLE}"
