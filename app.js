(function () {
    "use strict";

    var state = {
        currentFiles: null,
        loadedFile: null,
        coordTimer: null,
        errorHookInstalled: false
    };

    var els = {};

    function byId(id) {
        return document.getElementById(id);
    }

    function initElements() {
        els.fileInput = byId("file-input");
        els.reloadButton = byId("reload-button");
        els.dropZone = byId("drop-zone");
        els.statusLine = byId("status-line");
        els.metaFilename = byId("meta-filename");
        els.metaFilesize = byId("meta-filesize");
        els.metaDimensions = byId("meta-dimensions");
        els.metaVoxels = byId("meta-voxels");
        els.metaCoord = byId("meta-coord");
        els.metaState = byId("meta-state");
    }

    function setStatus(message, metaState) {
        if (els.statusLine) {
            els.statusLine.textContent = message;
        }

        if (els.metaState && metaState) {
            els.metaState.textContent = metaState;
        }
    }

    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) {
            return "-";
        }

        var units = ["B", "KB", "MB", "GB"];
        var value = bytes;
        var index = 0;

        while (value >= 1024 && index < units.length - 1) {
            value /= 1024;
            index += 1;
        }

        return (index === 0 ? value.toFixed(0) : value.toFixed(1)) + " " + units[index];
    }

    function setIdleMetadata() {
        els.metaDimensions.textContent = "-";
        els.metaVoxels.textContent = "-";
        els.metaCoord.textContent = "-";
    }

    function updateFileMetadata(file) {
        els.metaFilename.textContent = file ? file.name : "No file loaded";
        els.metaFilesize.textContent = file ? formatBytes(file.size) : "-";
    }

    function getContainer() {
        return window.papayaContainers && window.papayaContainers.length ? window.papayaContainers[0] : null;
    }

    function getViewer() {
        var container = getContainer();
        return container ? container.viewer : null;
    }

    function getLoadedVolume() {
        var viewer = getViewer();
        return viewer && viewer.volume ? viewer.volume : null;
    }

    function updateStudyMetadataFromViewer() {
        var viewer = getViewer();
        var volume = getLoadedVolume();

        if (!viewer || !volume || !viewer.initialized) {
            return;
        }

        var header = volume.header;
        var dims = header.imageDimensions;
        var voxels = header.voxelDimensions;

        els.metaDimensions.textContent = dims.xDim + " x " + dims.yDim + " x " + dims.zDim;
        els.metaVoxels.textContent = [
            voxels.xSize.toFixed(3),
            voxels.ySize.toFixed(3),
            voxels.zSize.toFixed(3)
        ].join(" x ") + " " + voxels.getSpatialUnitString();

        updateCoordMetadata();
    }

    function updateCoordMetadata() {
        var viewer = getViewer();

        if (!viewer || !viewer.initialized) {
            els.metaCoord.textContent = "-";
            return;
        }

        var coord = viewer.currentCoord;
        els.metaCoord.textContent = coord.x + ", " + coord.y + ", " + coord.z;
    }

    function attachCoordinatePolling() {
        if (state.coordTimer) {
            window.clearInterval(state.coordTimer);
        }

        state.coordTimer = window.setInterval(function () {
            updateCoordMetadata();
        }, 180);
    }

    function rebuildPapayaWithFiles(files) {
        var container = getContainer();
        if (!container || !files || !files.length) {
            return;
        }

        state.currentFiles = files;
        state.loadedFile = files[0];
        state.errorHookInstalled = false;
        updateFileMetadata(state.loadedFile);
        setStatus("Loading " + state.loadedFile.name + "...", "Loading");
        els.reloadButton.disabled = false;

        var nextParams = [];
        nextParams.worldSpace = true;
        nextParams.showOrientation = true;
        nextParams.showRuler = true;
        nextParams.smoothDisplay = true;
        nextParams.kioskMode = false;
        nextParams.showControlBar = false;
        nextParams.allowScroll = true;
        nextParams.showImageButtons = false;
        nextParams.showControls = true;
        nextParams.showEULA = false;
        nextParams.files = [files];
        nextParams.loadingComplete = function () {
            if (window.CTViewerApp && typeof window.CTViewerApp.handlePapayaLoaded === "function") {
                window.CTViewerApp.handlePapayaLoaded();
            }
        };

        window.papaya.Container.resetViewer(0, nextParams);
    }

    function handleFiles(fileList) {
        if (!fileList || !fileList.length) {
            return;
        }

        var files = Array.prototype.slice.call(fileList);
        var validFiles = files.filter(function (file) {
            return /\.nii(\.gz)?$/i.test(file.name);
        });

        if (!validFiles.length) {
            setStatus("Only .nii or .nii.gz files are supported for this viewer.", "Unsupported File");
            return;
        }

        rebuildPapayaWithFiles(validFiles);
    }

    function setDropZoneActive(active) {
        if (!els.dropZone) {
            return;
        }

        if (active) {
            els.dropZone.classList.add("is-active");
        } else {
            els.dropZone.classList.remove("is-active");
        }
    }

    function bindUploadUI() {
        els.fileInput.addEventListener("change", function (event) {
            handleFiles(event.target.files);
            els.fileInput.value = "";
        });

        els.reloadButton.addEventListener("click", function () {
            if (state.currentFiles && state.currentFiles.length) {
                rebuildPapayaWithFiles(state.currentFiles);
            }
        });

        ["dragenter", "dragover"].forEach(function (eventName) {
            els.dropZone.addEventListener(eventName, function (event) {
                event.preventDefault();
                setDropZoneActive(true);
            });
        });

        ["dragleave", "dragend"].forEach(function (eventName) {
            els.dropZone.addEventListener(eventName, function () {
                setDropZoneActive(false);
            });
        });

        els.dropZone.addEventListener("drop", function (event) {
            event.preventDefault();
            setDropZoneActive(false);
            handleFiles(event.dataTransfer.files);
        });

        els.dropZone.addEventListener("click", function () {
            els.fileInput.click();
        });

        els.dropZone.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                els.fileInput.click();
            }
        });
    }

    function wirePapayaErrorState() {
        var container = getContainer();

        if (!container || !container.display || !container.display.drawError || state.errorHookInstalled) {
            return;
        }

        var originalDrawError = container.display.drawError.bind(container.display);

        container.display.drawError = function (message) {
            setStatus(message, "Load Error");
            originalDrawError(message);
        };

        state.errorHookInstalled = true;
    }

    function handlePapayaLoaded() {
        var fileName = state.loadedFile ? state.loadedFile.name : "image";
        wirePapayaErrorState();
        setStatus("Loaded " + fileName + ". You can scroll through slices or drag another file in.", "Loaded");
        updateStudyMetadataFromViewer();
    }

    document.addEventListener("DOMContentLoaded", function () {
        initElements();
        bindUploadUI();
        setIdleMetadata();
        updateFileMetadata(null);
        attachCoordinatePolling();
        setStatus("Ready for a local image file.", "Idle");
    });

    window.CTViewerApp = {
        handlePapayaLoaded: handlePapayaLoaded
    };
}());
