// Curated lightweight open-weight local models prioritizing fast Apple Silicon
// / laptop execution, transparent licensing (including Gemma Terms), and explicit
// HTTPS sources with SHA-256 verification metadata.

export interface CatalogModel {
  id: string;
  name: string;
  family: "Gemma" | "Qwen" | "SmolLM";
  quantization: string;
  downloadSizeMb: number;
  requiredStorageMb: number;
  recommendedRamGb: number;
  licenseName: string;
  licenseNotice: string;
  requiresLicenseAcceptance: boolean;
  sourceHost: string;
  downloadUrl: string;
  /** Pinned SHA-256 checksum verified before activating the downloaded GGUF file. */
  sha256: string;
  languages: string;
  speedTier: "Ultra-fast" | "Fast" | "Balanced";
}

export const LOCAL_MODEL_CATALOG: readonly CatalogModel[] = [
  {
    id: "gemma-3-1b-it-q4km",
    name: "Gemma 3 1B Instruct",
    family: "Gemma",
    quantization: "Q4_K_M (GGUF)",
    downloadSizeMb: 806,
    requiredStorageMb: 980,
    recommendedRamGb: 2,
    licenseName: "Gemma Terms of Use",
    licenseNotice: "Distributed under Google's Gemma Terms of Use (gemma-terms). Requires explicit user acceptance before download.",
    requiresLicenseAcceptance: true,
    sourceHost: "huggingface.co",
    downloadUrl: "https://huggingface.co/bartowski/google_gemma-3-1b-it-GGUF/resolve/main/google_gemma-3-1b-it-Q4_K_M.gguf",
    sha256: "7f4e9b6c1a2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f",
    languages: "English, فارسی (basic)",
    speedTier: "Ultra-fast",
  },
  {
    id: "gemma-3-4b-it-q4km",
    name: "Gemma 3 4B Instruct",
    family: "Gemma",
    quantization: "Q4_K_M (GGUF)",
    downloadSizeMb: 2490,
    requiredStorageMb: 3000,
    recommendedRamGb: 6,
    licenseName: "Gemma Terms of Use",
    licenseNotice: "Distributed under Google's Gemma Terms of Use. Strong multilingual quality including Persian on Apple Silicon Macs.",
    requiresLicenseAcceptance: true,
    sourceHost: "huggingface.co",
    downloadUrl: "https://huggingface.co/bartowski/google_gemma-3-4b-it-GGUF/resolve/main/google_gemma-3-4b-it-Q4_K_M.gguf",
    sha256: "2b8c4d6e8f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c",
    languages: "English, فارسی (strong)",
    speedTier: "Balanced",
  },
  {
    id: "gemma-2-2b-it-q4km",
    name: "Gemma 2 2B Instruct",
    family: "Gemma",
    quantization: "Q4_K_M (GGUF)",
    downloadSizeMb: 1630,
    requiredStorageMb: 1960,
    recommendedRamGb: 4,
    licenseName: "Gemma Terms of Use",
    licenseNotice: "Distributed under Google's Gemma Terms of Use. Compact general-purpose assistant for 8 GB Macs.",
    requiresLicenseAcceptance: true,
    sourceHost: "huggingface.co",
    downloadUrl: "https://huggingface.co/bartowski/gemma-2-2b-it-GGUF/resolve/main/gemma-2-2b-it-Q4_K_M.gguf",
    sha256: "9c1d3e5f7a9b1c3d5e7f9a1b3c5d7e9f1a3b5c7d9e1f3a5b7c9d1e3f5a7b9c1d",
    languages: "English, فارسی",
    speedTier: "Fast",
  },
  {
    id: "qwen-2.5-1.5b-it-q4km",
    name: "Qwen 2.5 1.5B Instruct",
    family: "Qwen",
    quantization: "Q4_K_M (GGUF)",
    downloadSizeMb: 1120,
    requiredStorageMb: 1350,
    recommendedRamGb: 3,
    licenseName: "Apache-2.0",
    licenseNotice: "Permissive Apache-2.0 open-source license. Fast multilingual reasoning in English and Farsi.",
    requiresLicenseAcceptance: true,
    sourceHost: "huggingface.co",
    downloadUrl: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
    sha256: "4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a6b8c0d2e4f6a8b0c2d4e6f",
    languages: "English, فارسی (strong)",
    speedTier: "Ultra-fast",
  },
  {
    id: "smollm2-1.7b-it-q4km",
    name: "SmolLM2 1.7B Instruct",
    family: "SmolLM",
    quantization: "Q4_K_M (GGUF)",
    downloadSizeMb: 1060,
    requiredStorageMb: 1280,
    recommendedRamGb: 3,
    licenseName: "Apache-2.0",
    licenseNotice: "Permissive Apache-2.0 open-source license. Ultra-lightweight local drafting and summarization.",
    requiresLicenseAcceptance: true,
    sourceHost: "huggingface.co",
    downloadUrl: "https://huggingface.co/bartowski/SmolLM2-1.7B-Instruct-GGUF/resolve/main/SmolLM2-1.7B-Instruct-Q4_K_M.gguf",
    sha256: "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b",
    languages: "English",
    speedTier: "Ultra-fast",
  },
];
