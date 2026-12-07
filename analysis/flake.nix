# The ingest images, one per language (x86_64-linux: Cloudflare and wrangler dev run amd64)
{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    pyproject-nix = {
      url = "github:pyproject-nix/pyproject.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    uv2nix = {
      url = "github:pyproject-nix/uv2nix";
      inputs.pyproject-nix.follows = "pyproject-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    pyproject-build-systems = {
      url = "github:pyproject-nix/build-system-pkgs";
      inputs.pyproject-nix.follows = "pyproject-nix";
      inputs.uv2nix.follows = "uv2nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    nix2container = {
      url = "github:nlewo/nix2container";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      nixpkgs,
      pyproject-nix,
      uv2nix,
      pyproject-build-systems,
      nix2container,
      ...
    }:
    let
      inherit (nixpkgs) lib;
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      n2c = nix2container.packages.${system};
      cacert = "${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt";
      # Each language and the lexicon inputs its build reads
      languages = builtins.fromJSON (builtins.readFile ../languages.json);
      langs = lib.attrNames languages;

      # The venvs from the repo's uv workspace (../pyproject.toml, ../uv.lock): the analysis,
      # the lexicon build (../lexicon) and what both use (../lib/py)
      workspace = uv2nix.lib.workspace.loadWorkspace { workspaceRoot = ../.; };
      pythonSet =
        (pkgs.callPackage pyproject-nix.build.packages { python = pkgs.python312; }).overrideScope
          (
            lib.composeManyExtensions [
              pyproject-build-systems.overlays.wheel
              (workspace.mkPyprojectOverlay { sourcePreference = "wheel"; })
              # Only what each package is built from, so other changes (tests, scripts) make no
              # new image or lexicon
              (
                _: prev:
                let
                  built =
                    root:
                    lib.fileset.toSource {
                      inherit root;
                      fileset = lib.fileset.unions [
                        (root + "/pyproject.toml")
                        (root + "/src")
                      ];
                    };
                in
                {
                  skolia-analysis = prev.skolia-analysis.overrideAttrs { src = built ./.; };
                  skolia-lexicon = prev.skolia-lexicon.overrideAttrs { src = built ../lexicon; };
                  skolia = prev.skolia.overrideAttrs { src = built ../lib/py; };
                }
              )
            ]
          );
      venv = pythonSet.mkVirtualEnv "skolia-ingest-env" { skolia-analysis = [ ]; };
      # Everything but the workspace's packages, for a layer a code change doesn't touch
      depsEnv = pythonSet.mkVirtualEnv "skolia-ingest-deps" (
        removeAttrs pythonSet.skolia-analysis.dependencies [ "skolia" ]
      );
      # The lexicon build's, without the analysis or its dependencies (torch, stanza, COMBO),
      # so the lexicon changes only when it, lib/py or their dependencies do
      lexiconEnv = pythonSet.mkVirtualEnv "skolia-lexicon-env" { skolia-lexicon = [ ]; };

      # The models, pinned by revision and hash
      fetched =
        name: hash: script:
        pkgs.runCommand name
          {
            nativeBuildInputs = [ (pythonSet.mkVirtualEnv "hf-fetch" { huggingface-hub = [ ]; }) ];
            outputHashMode = "recursive";
            outputHashAlgo = "sha256";
            outputHash = hash;
            SSL_CERT_FILE = cacert;
            impureEnvVars = lib.fetchers.proxyImpureEnvVars ++ [ "HF_TOKEN" ];
          }
          ''
            export HOME=$TMPDIR HF_HOME=$TMPDIR/hf HF_HUB_DISABLE_TELEMETRY=1
            ${script}
          '';
      hfModel =
        name: repo: rev: files: hash:
        fetched "hf-${name}" hash ''
          HF_HUB_CACHE=$out python ${./scripts/fetch_model.py} ${repo} ${rev} ${lib.escapeShellArgs files}
          rm -rf $out/.locks
        '';
      # The XLM-RoBERTa COMBO's models are built on: its config and tokenizer, as COMBO's
      # checkpoints replace the base model's weights
      xlmRobertaBase =
        hfModel "xlm-roberta-base" "FacebookAI/xlm-roberta-base" "e73636d4f797dec63c3081bb6ed5c7b0bb3f2089"
          [
            "config.json"
            "sentencepiece.bpe.model"
            "tokenizer.json"
            "tokenizer_config.json"
          ]
          "sha256-AiE0f3w7c5qhE004zkD5m/LT6tIpjL8BvEYWF7Qp6JE=";
      # COMBO's registry of models, where it looks up a model's language before loading its
      # segmenter
      comboNlpModels =
        hfModel "combo-nlp-models" "clarin-pl/combo-nlp-models" "668b5a5d5f1afb5b57b0d9b04062c5ed3f812005"
          [ ]
          "sha256-6Bo6Gen1mi5AcUOvnnV4XvVmJlMUuOJhCvBOzk1Wu6g=";
      hfModels = {
        pl = [
          xlmRobertaBase
          (hfModel "combo-nlp" "clarin-pl/combo-nlp-xlm-roberta-base-polish-pdb-ud2.18"
            "f88e8ac3f57ea0e44e843f9ce85356963825ecae"
            [ ]
            "sha256-x0WRMD7J+cw0IKdxl6sUBBiOQ/t3h9hUUQMI8smtJRE="
          )
          (hfModel "combo-seg" "clarin-pl/combo-seg-xlm-roberta-base-polish-pdb-ud2.18"
            "dc9865fad8aa7978f96fa69bc4e30a1943535f8e"
            [ ]
            "sha256-UZh3WxTUi6s0Ib9CL4XsqFwhzZSH/EhWoe5L6Kt/1xs="
          )
          comboNlpModels
        ];
        ru = [
          xlmRobertaBase
          (hfModel "combo-nlp-ru" "clarin-pl/combo-nlp-xlm-roberta-base-russian-syntagrus-ud2.17"
            "afd3ac177d7b97f767540a8140465fe8acf92e7f"
            [ ]
            "sha256-EhPi46u580jWggEB6UEWN600wpF7upZ9bRaMBTrKrfc="
          )
          (hfModel "combo-seg-ru" "clarin-pl/combo-seg-xlm-roberta-base-russian-syntagrus-ud2.17"
            "29b333e2fb43f94c68e359c01be8f638438c2fb7"
            [ ]
            "sha256-DnlrRSag+FcdX2ZPBtk63CaA7nw/Lz2wwAA2LBbiB/A="
          )
          comboNlpModels
        ];
        # The ELECTRA Stanza's models are built on, which Stanza loads from the Hub cache
        en = [
          (hfModel "electra-large" "google/electra-large-discriminator"
            "c13c3df7efadc2162f42588bd28eb4e187d602a5"
            [
              "config.json"
              "pytorch_model.bin"
              "tokenizer.json"
              "tokenizer_config.json"
              "vocab.txt"
            ]
            "sha256-68UE7QouKQsWJ6Qqums8FjEKdT5HCCb6z+RIGwehqQ8="
          )
        ];
        # The CamemBERT Stanza's French models are built on, the revision and files
        # Stanza 1.15.0 loaded when they were scored (EVALUATION.md)
        fr = [
          (hfModel "camembert-large" "camembert/camembert-large"
            "c6e4955c7654931d38dd1b103e8a83fc69e46b53"
            [
              "added_tokens.json"
              "config.json"
              "model.safetensors"
              "sentencepiece.bpe.model"
              "special_tokens_map.json"
              "tokenizer.json"
              "tokenizer_config.json"
            ]
            "sha256-Fo8HSG6OTLS/IZyDshh1UMdlUh6aO5YjLlNV7u0B8VA="
          )
        ];
        # The Chinese ELECTRA Stanza's Simplified Chinese models are built on
        zh = [
          (hfModel "chinese-electra-180g-large" "hfl/chinese-electra-180g-large-discriminator"
            "d017e219578df8e4885484edbc8969dbdea9cbe0"
            [
              "added_tokens.json"
              "config.json"
              "pytorch_model.bin"
              "special_tokens_map.json"
              "tokenizer.json"
              "tokenizer_config.json"
              "vocab.txt"
            ]
            "sha256-DTBUNoFYRKCr7Yu8C+3wLfWFm9YYUVcaB6+dx3yQEC0="
          )
        ];
      };
      # Stanza's default_accurate models for stanza 1.15.0 (uv.lock), which it finds
      # through resources.json. French's and Chinese's revisions are their repos' v1.15.0
      # tags, where Stanza 1.15.0 downloads from.
      stanzaModels = {
        en = fetched "stanza-en" "sha256-CF2X1eOj/xrBEmj1g7yvokAgvpNVCgcighkYFdIib0U=" ''
          python ${./scripts/fetch_stanza.py} $out en 4003b0a5a175588fd8f6cb17fde741350f5fd725 \
            tokenize/combined_charlm.pt mwt/combined.pt lemma/combined_charlm.pt \
            pos/combined_electra-large.pt depparse/combined_electra-large.pt \
            pretrain/conll17.pt forward_charlm/1billion.pt backward_charlm/1billion.pt
        '';
        fr = fetched "stanza-fr" "sha256-i8LqEOaRCGOun137tZl/MaVWqZt0ppeW8ui29igLIqo=" ''
          python ${./scripts/fetch_stanza.py} $out fr 8fe630b3494cb98b6eb4374ede125b241d74cd94 \
            tokenize/combined_charlm.pt mwt/combined.pt lemma/combined_charlm.pt \
            pos/combined_camembert-large.pt depparse/combined_camembert-large.pt \
            pretrain/conll17.pt forward_charlm/newswiki.pt backward_charlm/newswiki.pt
        '';
        zh = fetched "stanza-zh" "sha256-593iTdxh7bY+nW/WeT6hT4Xg+uVHkn8qE9Xo80Cq8kY=" ''
          python ${./scripts/fetch_stanza.py} $out zh-hans 1a7af107ab8949af00b17882356159e7ac4f78f8 \
            tokenize/gsdsimp_charlm.pt lemma/gsdsimp_charlm.pt \
            pos/gsdsimp_electra-large.pt depparse/gsdsimp_electra-large.pt \
            pretrain/fasttext157.pt forward_charlm/gigaword.pt backward_charlm/gigaword.pt
        '';
      };
      # pkuseg's Chinese word segmenter (the zh plugin's PKUSEG_MODEL), unpacked where the
      # plugin looks under PKUSEG_HOME; the URL spacy-pkuseg downloads it from
      pkusegHome = pkgs.linkFarm "pkuseg-home" {
        spacy_ontonotes = pkgs.fetchzip {
          url = "https://github.com/explosion/spacy-pkuseg/releases/download/v0.0.26/spacy_ontonotes.zip";
          hash = "sha256-VGyjKGmnZ+KRId/O87S4pOB/qt5c8PcuIe/gkdxCWB4=";
          stripRoot = false;
        };
      };
      # Stanza's name for a language, where it differs (the plugin's STANZA_LANG)
      stanzaLang = lang: { zh = "zh-hans"; }.${lang} or lang;
      stanzaResources =
        lang:
        pkgs.runCommand "stanza-resources" { } ''
          mkdir $out
          ln -s ${stanzaModels.${lang}}/${stanzaLang lang} $out/${stanzaLang lang}
          ln -s ${
            pkgs.fetchurl {
              # A commit, as main's copy changes (it did on 2026-11-09)
              url = "https://raw.githubusercontent.com/stanfordnlp/stanza-resources/967b3ec9bc08ff876e351c4364f27455b3f0a2b6/resources_1.15.0.json";
              sha256 = "ed01f17735f351e8f08fda331c3208091657d79420a2a10b4f9cfbc685f3d65d";
            }
          } $out/resources.json
        '';
      # A language's models merged into one Hub cache
      hub =
        lang:
        pkgs.runCommand "hf-hub-${lang}" { } ''
          mkdir $out
          ${lib.concatMapStrings (m: "ln -s ${m}/models--* $out/\n") hfModels.${lang}}
        '';

      # The lexicons, from the inputs pinned in inputs.sha256, which scripts/fetch_inputs.sh
      # puts in the store, a language's being those ../languages.json lists for it
      pinned = lib.listToAttrs (
        map (
          line:
          let
            sha256 = lib.head (lib.splitString "  " line);
            name = lib.last (lib.splitString "  " line);
          in
          lib.nameValuePair name (
            (pkgs.requireFile {
              inherit name sha256;
              message = "${name} isn't in the store: analysis/scripts/fetch_inputs.sh puts it there";
            }).overrideAttrs
              { meta = { }; }
          )
        ) (lib.filter (l: l != "") (lib.splitString "\n" (builtins.readFile ./inputs.sha256)))
      );
      input = lib.mapAttrs (_: language: lib.genAttrs language.inputs (name: pinned.${name})) languages;
      walenty = pkgs.runCommand "skolia-walenty" { nativeBuildInputs = [ lexiconEnv pkgs.unzip ]; } ''
        mkdir $out
        unzip -q ${input.pl."walenty_20180630-text.zip"} -d walenty
        skolia-build-valency walenty/walenty_20180630-text $out/pl-valency.json
      '';

      # Each language's lexicon: the lexicon Worker's D1 lexicon as a SQLite file in D1's schema
      # (lexicon-api/migrations), which infra/load-lexicon.py copies into D1. Not in the images. The
      # migrations keep the store name they had under api/, so moving them changed no build.
      migrations = builtins.path {
        path = ../lexicon-api/migrations;
        name = "lexicon-migrations";
      };
      lexicon = {
        en = pkgs.runCommand "skolia-lexicon-en" { nativeBuildInputs = [ lexiconEnv ]; } ''
          mkdir $out
          skolia-build-lexicon en ${input.en."kaikki.org-dictionary-English.jsonl"} ${migrations} \
            $out/en.sqlite
        '';
        fr = pkgs.runCommand "skolia-lexicon-fr" { nativeBuildInputs = [ lexiconEnv ]; } ''
          mkdir $out
          skolia-build-lexicon fr ${input.fr."kaikki.org-dictionary-French.jsonl"} ${migrations} \
            $out/fr.sqlite
        '';
        pl = pkgs.runCommand "skolia-lexicon-pl" { nativeBuildInputs = [ lexiconEnv ]; } ''
          mkdir $out
          skolia-build-lexicon pl ${input.pl."kaikki.org-dictionary-Polish.jsonl"} ${migrations} \
            $out/pl.sqlite --commons ${input.pl."commons-recordings-pl.txt"} --data ${walenty}
        '';
        ru = pkgs.runCommand "skolia-lexicon-ru" { nativeBuildInputs = [ lexiconEnv ]; } ''
          mkdir $out
          skolia-build-lexicon ru ${input.ru."kaikki.org-dictionary-Russian.jsonl"} ${migrations} \
            $out/ru.sqlite
        '';
        zh = pkgs.runCommand "skolia-lexicon-zh" { nativeBuildInputs = [ lexiconEnv ]; } ''
          mkdir $out data
          ln -s ${input.zh."cedict_ts.u8"} data/cedict_ts.u8
          ln -s ${input.zh."Unihan.zip"} data/Unihan.zip
          skolia-build-lexicon zh ${input.zh."kaikki.org-dictionary-Chinese.jsonl"} ${migrations} \
            $out/zh.sqlite --data data
          skolia-check-zh-readings $out/zh.sqlite ${../lexicon/tests/zh/first_readings.tsv}
        '';
      };

      env =
        lang:
        {
          PATH = "${venv}/bin";
          PYTHONUNBUFFERED = "1";
          HOME = "/tmp";
          SSL_CERT_FILE = cacert;
          HF_HUB_OFFLINE = "1";
          HF_HUB_CACHE = "${hub lang}";
          SKOLIA_HTTP_PORT = "8080";
          SKOLIA_LANGS = lang;
        }
        // lib.optionalAttrs (lang == "pl") { SKOLIA_DATA = "${walenty}"; }
        // lib.optionalAttrs (stanzaModels ? ${lang}) {
          STANZA_RESOURCES_DIR = "${stanzaResources lang}";
        }
        // lib.optionalAttrs (lang == "zh") { PKUSEG_HOME = "${pkusegHome}"; };

      # One layer per model (Cloudflare's registry times out committing a 3 GB layer),
      # PyTorch, the other dependencies; the code and the rest on top
      root = pkgs.runCommand "root" { } "mkdir -p $out/tmp";
      # Nested layers come first, so Python is the bottom layer: Cloudflare fails to unpack an
      # image whose first layer is over about 504 MiB (cloudflare/containers#265)
      pythonLayer = n2c.nix2container.buildLayer { deps = [ pkgs.python312 ]; };
      torchLayer = n2c.nix2container.buildLayer {
        deps = [ pythonSet.torch ];
        layers = [ pythonLayer ];
      };
      depsLayer = n2c.nix2container.buildLayer {
        deps = [ depsEnv ];
        layers = [ torchLayer ];
      };
      image =
        lang:
        n2c.nix2container.buildImage {
          name = "skolia-ingest-${lang}";
          layers =
            map (m: n2c.nix2container.buildLayer { deps = [ m ]; }) (
              hfModels.${lang}
              ++ lib.optional (stanzaModels ? ${lang}) stanzaModels.${lang}
              ++ lib.optional (lang == "zh") pkusegHome
            )
            ++ [
              torchLayer
              depsLayer
            ];
          copyToRoot = [ root ];
          perms = [
            {
              path = root;
              regex = "/tmp";
              mode = "1777";
            }
          ];
          config = {
            Cmd = [ "${venv}/bin/skolia-ingest" ];
            Env = lib.mapAttrsToList (k: v: "${k}=${v}") (env lang // { LOG_FORMAT = "json"; });
            ExposedPorts."8080/tcp" = { };
          };
        };

      # Fails if the parser needs a model file the image doesn't have
      check =
        lang:
        pkgs.runCommand "skolia-ingest-check-${lang}"
          (removeAttrs (env lang) [ "PATH" ] // { nativeBuildInputs = [ venv ]; })
          ''
            export HOME=$TMPDIR
            python -c "from skolia_analysis import lang; p = lang.plugin('${lang}'); p.parser(p.DEFAULT_MODEL)"
            touch $out
          '';

      # What deploy-ingest pushes to the Nix cache: an image's build but the models, which
      # would fill it. Nothing here references them (a push takes a path's whole closure).
      cacheable =
        lang:
        pkgs.linkFarmFromDrvs "cacheable-${lang}" (
          [
            depsEnv
            venv
            lexicon.${lang}
            n2c.nix2container-bin
            n2c.skopeo-nix2container
          ]
          ++ lib.optional (lang == "pl") walenty
        );

      # Each machine copies the (x86_64-linux) images with its own skopeo
      perLang =
        host: f:
        lib.listToAttrs (map (lang: lib.nameValuePair "${f.prefix}-${lang}" (f.value lang)) langs);
      packages =
        host:
        perLang host {
          prefix = "ingest";
          value =
            lang:
            image lang
            // {
              copyTo = nixpkgs.legacyPackages.${host}.writeShellApplication {
                name = "copy-to";
                runtimeInputs = [ nix2container.packages.${host}.skopeo-nix2container ];
                text = ''skopeo --insecure-policy copy nix:${image lang} "$@"'';
              };
            };
        }
        // perLang host {
          prefix = "lexicon";
          value = lang: lexicon.${lang};
        }
        // perLang host {
          prefix = "cacheable";
          value = cacheable;
        }
        # deploy-ingest.sh reads each pushed image's digest with it. nixpkgs', which the
        # binary cache has, not nix2container's patched one (copyTo's nix: transport), which
        # each deploy would build.
        // {
          skopeo = nixpkgs.legacyPackages.${host}.skopeo;
          inherit walenty;
        };
    in
    {
      packages = lib.genAttrs [ "x86_64-linux" "aarch64-darwin" ] packages;
      checks.${system} = lib.genAttrs langs check;
    };
}
