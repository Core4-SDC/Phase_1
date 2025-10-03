// InspectionViewModalWithAI.jsx
import React, { useState, useEffect, useRef } from "react";
import '../style/InspectionViewModal.css';

export default function InspectionViewModal({
  inspection,
  transformers,
  onClose,
  updateInspection,
  updateTransformer
}) {
  const transformer = transformers.find(t => t.id === inspection.transformer);
  const uploader = "Admin";
  const weatherOptions = ["Sunny", "Rainy", "Cloudy"];

  // --- Baseline state ---
  const [baselineImage, setBaselineImage] = useState(inspection.baselineImage || transformer?.baselineImage || null);
  const [baselineWeather, setBaselineWeather] = useState(inspection.baselineWeather || transformer?.weather || "Sunny");
  const [baselineUploadDate, setBaselineUploadDate] = useState(inspection.baselineUploadDate || transformer?.baselineUploadDate || null);
  const [localBaselineChanged, setLocalBaselineChanged] = useState(false);
  useEffect(() => {
    if (!localBaselineChanged) {
      setBaselineImage(transformer?.baselineImage || null);
      setBaselineWeather(transformer?.weather || "Sunny");
      setBaselineUploadDate(transformer?.baselineUploadDate || null);
    }
  }, [transformer, localBaselineChanged]);

  const [baselineImageURL, setBaselineImageURL] = useState(null);
  useEffect(() => {
    if (!baselineImage) { setBaselineImageURL(null); return; }
    if (baselineImage instanceof File || baselineImage instanceof Blob) {
      const url = URL.createObjectURL(baselineImage);
      setBaselineImageURL(url);
      return () => URL.revokeObjectURL(url);
    } else { setBaselineImageURL(baselineImage); }
  }, [baselineImage]);

  // --- Maintenance state ---
  const [maintenanceImage, setMaintenanceImage] = useState(inspection.maintenanceImage || null);
  const [maintenanceWeather, setMaintenanceWeather] = useState(inspection.maintenanceWeather || "Sunny");
  const [maintenanceUploadDate, setMaintenanceUploadDate] = useState(inspection.maintenanceUploadDate || null);
  const [localMaintenanceChanged, setLocalMaintenanceChanged] = useState(false);
  useEffect(() => {
    if (!localMaintenanceChanged && transformer?.maintenanceImage) {
      setMaintenanceImage(transformer.maintenanceImage);
      setMaintenanceWeather(transformer?.maintenanceWeather || "Sunny");
      setMaintenanceUploadDate(transformer?.maintenanceUploadDate || null);
    }
  }, [transformer, localMaintenanceChanged]);

  const [maintenanceImageURL, setMaintenanceImageURL] = useState(null);
  useEffect(() => {
    if (!maintenanceImage) { setMaintenanceImageURL(null); return; }
    if (maintenanceImage instanceof File || maintenanceImage instanceof Blob) {
      const url = URL.createObjectURL(maintenanceImage);
      setMaintenanceImageURL(url);
      return () => URL.revokeObjectURL(url);
    } else { setMaintenanceImageURL(maintenanceImage); }
  }, [maintenanceImage]);

  const [showBaselinePreview, setShowBaselinePreview] = useState(false);

  // --- Progress status ---
  const [progressStatus, setProgressStatus] = useState(
    inspection.progressStatus || {
      thermalUpload: inspection.maintenanceImage ? "Completed" : "Pending",
      aiAnalysis: inspection.maintenanceImage ? "In Progress" : "Pending",
      review: inspection.maintenanceImage ? "In Progress" : "Pending"
    }
  );

  // --- Completion ---
  const [isCompleted, setIsCompleted] = useState(false);
  const handleComplete = () => {
    const updatedInspection = {
      ...inspection,
      status: "Completed",
      inspectedDate: inspection.date,
      date: null,
      progressStatus: {
        thermalUpload: "Completed",
        aiAnalysis: "Completed",
        review: "Completed"
      }
    };
    setProgressStatus(updatedInspection.progressStatus);
    setIsCompleted(true);
    if (updateInspection) updateInspection(updatedInspection);
  };

  // --- Save handler (will also save annotations if present) ---
  const handleSave = async () => {
    // Persist inspection info (images & status)
    if (updateInspection) {
      updateInspection({
        ...inspection,
        baselineImage,
        baselineWeather,
        baselineUploadDate,
        maintenanceImage,
        maintenanceWeather,
        maintenanceUploadDate,
        progressStatus,
        inspectedDate: isCompleted ? inspection.date : inspection.inspectedDate,
        status: progressStatus.thermalUpload === "Completed" && isCompleted ? "Completed" : inspection.status
      });
    }

    // If there are annotations/anomalies, send to backend
    if (anomalies && anomalies.length > 0) {
      try {
        const payload = {
          inspectionId: inspection.id,
          anomalies: anomalies.map(a => ({
            id: a.id,
            x: Math.round(a.x),
            y: Math.round(a.y),
            w: Math.round(a.w),
            h: Math.round(a.h),
            confidence: a.confidence ?? null,
            severity: a.severity ?? null,
            comment: a.comment ?? null,
            deleted: !!a.deleted,
            source: a.source || 'ai' // 'ai' or 'user'
          }))
        };
        await fetch("http://localhost:8000/save_annotations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
      } catch (err) {
        console.error("Failed to save annotations", err);
      }
    }

    onClose();
  };

  // --- Upload handlers ---
  const handleBaselineUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const now = new Date().toLocaleString();
        setBaselineImage(reader.result);
        setBaselineUploadDate(now);
        setLocalBaselineChanged(true);
        if (updateTransformer && transformer) {
          updateTransformer({
            ...transformer,
            baselineImage: reader.result,
            baselineUploadDate: now,
            weather: baselineWeather
          });
        }
      };
      reader.readAsDataURL(file);
    }
  };
  const handleDeleteBaseline = () => {
    setBaselineImage(null);
    setBaselineUploadDate(null);
    setBaselineWeather("Sunny");
    setLocalBaselineChanged(false);
    if (updateTransformer && transformer) {
      updateTransformer({
        ...transformer,
        baselineImage: null,
        baselineUploadDate: null,
        weather: "Sunny",
      });
    }
  };
  const handleMaintenanceUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setMaintenanceImage(reader.result);
        setLocalMaintenanceChanged(true);
        setProgressStatus({
          thermalUpload: "Completed",
          aiAnalysis: "Pending",
          review: "Pending"
        });
      };
      reader.readAsDataURL(file);
    }
  };

  // ---------------- AI Analysis + Annotations ----------------
  const [annotatedImage, setAnnotatedImage] = useState(null); // data-uri or url
  const [anomalies, setAnomalies] = useState([]); // {id,x,y,w,h,confidence,comment,source,deleted}
  const [isRunningAI, setIsRunningAI] = useState(false);

  // Canvas / image refs for adding boxes
  const annotatedImgRef = useRef(null);
  const annotLayerRef = useRef(null);
  const [isAddingBox, setIsAddingBox] = useState(false);
  const [newBoxStart, setNewBoxStart] = useState(null);

  // Helper: convert dataURL to File for upload
  function dataURLtoFile(dataurl, filename) {
    if (!dataurl) return null;
    const arr = dataurl.split(',');
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new File([u8arr], filename, { type: mime });
  }

  // Run AI: POST baseline + maintenance to /analyze
  const handleRunAI = async () => {
    if (!baselineImage || !maintenanceImage) {
      alert("Upload both baseline and maintenance images before running AI analysis.");
      return;
    }
    setIsRunningAI(true);
    setProgressStatus(prev => ({ ...prev, aiAnalysis: "In Progress" }));

    try {
      const form = new FormData();
      // backend expects files; convert dataURI to File if necessary
      const bfile = baselineImage instanceof File ? baselineImage : dataURLtoFile(baselineImage, 'baseline.png');
      const mfile = maintenanceImage instanceof File ? maintenanceImage : dataURLtoFile(maintenanceImage, 'maintenance.png');
      form.append('baseline', bfile);
      form.append('maintenance', mfile);
      form.append('inspection_id', inspection.id);

      const res = await fetch("http://localhost:8000/analyze", {
        method: "POST",
        body: form
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`AI analyze failed: ${txt}`);
      }

      const j = await res.json();
      // Expect: { annotatedImage: <data-uri or url>, anomalies: [{id,x,y,w,h,confidence,severity}] }
      setAnnotatedImage(j.annotatedImage);
      // map anomalies, ensure ids exist
      const mapped = (j.anomalies || []).map(a => ({
        id: a.id ?? `${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
        x: a.x, y: a.y, w: a.w, h: a.h,
        confidence: a.confidence ?? null,
        severity: a.severity ?? null,
        comment: a.comment ?? '',
        source: 'ai',
        deleted: false
      }));
      setAnomalies(mapped);
      setProgressStatus(prev => ({ ...prev, aiAnalysis: "Completed", review: "In Progress", thermalUpload: "Completed" }));
    } catch (err) {
      console.error(err);
      alert("AI analysis failed. See console for details.");
      setProgressStatus(prev => ({ ...prev, aiAnalysis: "Failed" }));
    } finally {
      setIsRunningAI(false);
    }
  };

  // Edit comment for anomaly
  const handleCommentChange = (id, text) => {
    setAnomalies(prev => prev.map(a => a.id === id ? { ...a, comment: text } : a));
  };

  // Delete (mark deleted) or restore
  const handleDeleteAnomaly = (id) => {
    setAnomalies(prev => prev.map(a => a.id === id ? { ...a, deleted: true } : a));
  };
  const handleRestoreAnomaly = (id) => {
    setAnomalies(prev => prev.map(a => a.id === id ? { ...a, deleted: false } : a));
  };

  // Add manual box (click-drag on annotated image)
  const getElementOffset = (el) => {
    const rect = el.getBoundingClientRect();
    return { left: rect.left + window.scrollX, top: rect.top + window.scrollY };
  };

  const onAnnotatedMouseDown = (e) => {
    if (!isAddingBox) return;
    const img = annotatedImgRef.current;
    if (!img) return;
    const offset = getElementOffset(img);
    const x = e.pageX - offset.left;
    const y = e.pageY - offset.top;
    setNewBoxStart({ x, y });
  };

  const onAnnotatedMouseUp = (e) => {
    if (!isAddingBox || !newBoxStart) return;
    const img = annotatedImgRef.current;
    if (!img) { setIsAddingBox(false); setNewBoxStart(null); return; }
    const offset = getElementOffset(img);
    const x2 = e.pageX - offset.left;
    const y2 = e.pageY - offset.top;
    const x = Math.max(0, Math.min(newBoxStart.x, x2));
    const y = Math.max(0, Math.min(newBoxStart.y, y2));
    const w = Math.abs(x2 - newBoxStart.x);
    const h = Math.abs(y2 - newBoxStart.y);
    if (w > 5 && h > 5) {
      const newAnom = {
        id: `user_${Date.now()}_${Math.random().toString(36).slice(2,6)}`,
        x, y, w, h,
        confidence: null,
        severity: null,
        comment: '',
        source: 'user',
        deleted: false
      };
      setAnomalies(prev => [...prev, newAnom]);
    }
    setIsAddingBox(false);
    setNewBoxStart(null);
  };

  // Remove all annotations (utility)
  const handleClearAnnotations = () => {
    if (!window.confirm("Clear all annotations?")) return;
    setAnomalies([]);
  };

  // ---------------- UI Render helpers ----------------
  const renderStep = (label, state) => {
    const color = state === "Completed" ? "green" : state === "In Progress" ? "orange" : state === "Failed" ? "red" : "grey";
    return (
      <div className="progress-step" key={label}>
        <div className="progress-circle" style={{ backgroundColor: color }}></div>
        <span className="progress-label"><strong>{label}</strong></span>
        <span className="progress-status"><strong>{state}</strong></span>
      </div>
    );
  };

  // Map anomalies to rendered overlay boxes using absolute positioned divs
  // Note: we assume backend coordinates are in image pixel coordinates of the annotatedImage
  const renderAnomalyOverlays = () => {
    if (!annotatedImage) return null;
    // We use the naturalWidth/naturalHeight of the <img> to calculate scaling if the displayed size differs
    const imgEl = annotatedImgRef.current;
    const scaleX = imgEl ? (imgEl.width / (imgEl.naturalWidth || imgEl.width)) : 1;
    const scaleY = imgEl ? (imgEl.height / (imgEl.naturalHeight || imgEl.height)) : 1;

    return anomalies.map(a => {
      const left = a.x * scaleX;
      const top = a.y * scaleY;
      const width = a.w * scaleX;
      const height = a.h * scaleY;
      const borderColor = a.deleted ? 'rgba(150,150,150,0.9)' : (a.source === 'ai' ? 'rgba(255,0,0,0.9)' : 'rgba(255,200,0,0.95)');
      const background = a.deleted ? 'rgba(200,200,200,0.15)' : 'transparent';
      return (
        <div
          key={a.id}
          className="annotation-box"
          style={{
            position: 'absolute',
            left: `${left}px`,
            top: `${top}px`,
            width: `${width}px`,
            height: `${height}px`,
            border: `2px solid ${borderColor}`,
            boxSizing: 'border-box',
            background
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', background: 'rgba(0,0,0,0.4)', color: '#fff', fontSize: 12, padding: '2px 4px' }}>
            <div>{a.source === 'ai' ? `AI (${a.confidence ? Math.round(a.confidence*100) + '%' : '—'})` : 'User'}</div>
            <div>
              {a.deleted ? (
                <button onClick={() => handleRestoreAnomaly(a.id)} style={{ marginLeft: 6 }}>Restore</button>
              ) : (
                <button onClick={() => handleDeleteAnomaly(a.id)} style={{ marginLeft: 6 }}>Delete</button>
              )}
            </div>
          </div>
          <textarea
            placeholder="Add comment..."
            value={a.comment || ''}
            onChange={(e) => handleCommentChange(a.id, e.target.value)}
            style={{ width: '100%', height: '60%', resize: 'none', border: 'none', padding: 4, boxSizing: 'border-box', background: 'rgba(255,255,255,0.9)' }}
          />
        </div>
      );
    });
  };

  // ---------------- JSX ----------------
  return (
    <div className="modal-overlay">
      <div className="modal-card">
        <h1 className="modal-title">Thermal Image</h1>

        <div className="modal-flex-horizontal">
          <div className="modal-section">
            <h3>Transformer Info</h3>
            <p><strong>Number:</strong> {transformer?.number || "N/A"}</p>
            <p><strong>Pole:</strong> {transformer?.pole || "N/A"}</p>
            <p><strong>Region:</strong> {transformer?.region || "N/A"}</p>
            <p><strong>Location:</strong> {transformer?.location || "N/A"}</p>
            <p><strong>Type:</strong> {transformer?.type || "N/A"}</p>
            <p><strong>Inspector:</strong> {inspection.inspector || "N/A"}</p>
            <p><strong>Inspection Date:</strong> {inspection.date || "N/A"}</p>
          </div>

          <div className="modal-section">
            <h3>Inspection Progress</h3>
            <div className="progress-bar-container">
              {renderStep("Thermal Image Upload", progressStatus.thermalUpload)}
              {renderStep("AI Analysis", progressStatus.aiAnalysis)}
              {renderStep("Thermal Image Review", progressStatus.review)}
            </div>
          </div>
        </div>

        <div className="modal-flex-horizontal">
          <div className="modal-section">
            <h3>Baseline Image</h3>
            <div className="weather-select">
              <label>
                Weather:
                <select value={baselineWeather} onChange={e => setBaselineWeather(e.target.value)} disabled={!baselineImage}>
                  {weatherOptions.map(w => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
            </div>
            {baselineImageURL ? (
              <div className="image-actions">
                <span>🖼️ Baseline Image uploaded</span>
                <button onClick={() => setShowBaselinePreview(true)}>👁️</button>
                <button onClick={handleDeleteBaseline} className="danger-btn">🗑️</button>
              </div>
            ) : (
              <>
                <input type="file" id="baselineUpload" onChange={handleBaselineUpload} style={{ display: "none" }} />
                <label htmlFor="baselineUpload" className="upload-btn">📤 Upload Baseline Image</label>
              </>
            )}
          </div>

          <div className="modal-section">
            <h3>Thermal Image</h3>
            <input type="file" id="maintenanceUpload" onChange={handleMaintenanceUpload} style={{ display: "none" }} />
            <label htmlFor="maintenanceUpload" className="upload-btn">Upload Thermal Image</label>
            <label style={{ display: 'block', marginTop: 8 }}>
              Weather:
              <select value={maintenanceWeather} onChange={e => setMaintenanceWeather(e.target.value)} style={{ marginLeft: 8 }}>
                {weatherOptions.map(w => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>

            <div style={{ marginTop: 12 }}>
              <button
                className="analysis-btn"
                onClick={handleRunAI}
                disabled={isRunningAI || !baselineImage || !maintenanceImage}
              >
                {isRunningAI ? "Running AI..." : "Run AI Analysis"}
              </button>
              <button
                style={{ marginLeft: 8 }}
                onClick={() => { setIsAddingBox(true); alert("Click and drag on annotated image to add manual box"); }}
                disabled={!annotatedImage}
              >
                Add Manual Box
              </button>
              <button style={{ marginLeft: 8 }} onClick={handleClearAnnotations}>Clear Annotations</button>
            </div>
          </div>
        </div>

        {baselineImageURL && maintenanceImageURL && (
          <div className="modal-section comparison">
            <h3 className="center-text">Thermal Image Comparison</h3>
            <div className="comparison-flex">
              <div className="image-card">
                <h4>Baseline Image</h4>
                <div className="image-box"><img src={baselineImageURL} alt="Baseline" style={{ maxWidth: '100%' }} /></div>
                <div className="image-info">
                  <p><strong>Date & Time:</strong> {baselineUploadDate || "N/A"}</p>
                  <p><strong>Weather:</strong> {baselineWeather}</p>
                  <p><strong>Uploader:</strong> {uploader}</p>
                  <p><strong>Image Type:</strong> Baseline</p>
                </div>
              </div>

              <div className="image-card">
                <h4>Thermal Image</h4>
                <div className="image-box"><img src={maintenanceImageURL} alt="Thermal" style={{ maxWidth: '100%' }} /></div>
                <div className="image-info">
                  <p><strong>Date & Time:</strong> {inspection.date || "N/A"}</p>
                  <p><strong>Weather:</strong> {maintenanceWeather}</p>
                  <p><strong>Uploader:</strong> {uploader}</p>
                  <p><strong>Image Type:</strong> Maintenance</p>
                </div>
              </div>
            </div>

            <div className="complete-button-container">
              <button className="inspection-complete-btn" onClick={handleComplete}>Complete</button>
            </div>
          </div>
        )}

        {/* Annotated AI results & editable overlays */}
        {annotatedImage && (
          <div className="modal-section">
            <h3>AI Annotated Image (Edit & Comment)</h3>
            <div
              className="annotation-container"
              style={{ position: 'relative', display: 'inline-block', border: '1px solid #ddd' }}
              onMouseDown={onAnnotatedMouseDown}
              onMouseUp={onAnnotatedMouseUp}
            >
              <img
                ref={annotatedImgRef}
                src={annotatedImage}
                alt="Annotated"
                style={{ display: 'block', maxWidth: 800, height: 'auto' }}
              />
              <div
                ref={annotLayerRef}
                style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', width: '100%', height: '100%' }}
              >
                {/* overlays are rendered absolutely relative to container using inline styles */}
                <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'auto' }}>
                  {renderAnomalyOverlays()}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 8 }}>
              <small>Boxes: red = AI, yellow = user. Use Delete/Restore and add comments. Click <strong>Add Manual Box</strong> then drag on image to create new boxes.</small>
            </div>
          </div>
        )}

        {showBaselinePreview && baselineImageURL && (
          <div className="modal-overlay">
            <div className="modal-card preview-card">
              <h3>Baseline Image Preview</h3>
              <img src={baselineImageURL} alt="Baseline Preview" className="preview-image" />
              <button onClick={() => setShowBaselinePreview(false)} className="inspection-cancel-btn">Close</button>
            </div>
          </div>
        )}

        <div className="inspection-modal-buttons" style={{ marginTop: 12 }}>
          <button onClick={handleSave} className="inspection-save-btn">Save</button>
          <button onClick={onClose} className="inspection-cancel-btn">Close</button>
        </div>
      </div>
    </div>
  );
}
