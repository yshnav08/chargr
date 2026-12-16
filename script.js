/**
 * Chargr Mobile, Laptop & Portable Device Charging Platform - Dual-Mode Controller
 * Seamlessly connects to Python HTTP Server & SQLite Database (chargr.db)
 * with instant fallback to Browser localStorage.
 * 
 * Reference: https://www.chargr.tech/ & https://www.enchargy.com/
 */

// Storage & Session Keys
const STORAGE_KEY = "chargr_device_data_v2";
const AUTH_KEY = "chargr_vendor_logged_in";

// Backend Connectivity State
let isBackendConnected = false;

// Default Demonstration Seed Dataset (Fallback & Baseline)
const DEFAULT_DEMO_DATA = {
    ratingsCount: {
        5: 89,
        4: 30,
        3: 7,
        2: 1,
        1: 1
    },
    tagsCount: {
        "Fast charging": 94,
        "Easy to carry / plug": 86,
        "Helpful vendor": 58,
        "Clean desk & hub": 72,
        "Charger issue": 4
    },
    reviews: [
        {
            id: "rev-seed-1",
            author: "Rahul K.",
            avatar: "RK",
            dateText: "✓ Verified device charge • 2 days ago",
            rating: 5,
            comment: "Fast charging for both my phone and laptop. Staff was very helpful with the Type-C adapter. Clean hub area.",
            tags: ["Fast charging", "Helpful vendor"],
            session: "CHG-9821",
            station: "Station A2",
            timeAgo: "2 days ago",
            acknowledged: true,
            vendorReply: "Thank you Rahul! We are glad you enjoyed charging at Green Café."
        },
        {
            id: "rev-seed-2",
            author: "Priya S.",
            avatar: "PS",
            dateText: "✓ Verified device charge • 5 days ago",
            rating: 4,
            comment: "Great portable charging hub while having coffee. Super convenient for my iPad and phone.",
            tags: ["Easy to carry / plug"],
            session: "CHG-9742",
            station: "Station A1",
            timeAgo: "5 days ago",
            acknowledged: false
        },
        {
            id: "rev-seed-3",
            author: "Amit M.",
            avatar: "AM",
            dateText: "✓ Verified device charge • 1 week ago",
            rating: 5,
            comment: "Smooth charging experience, clean café while working on my laptop. Everything worked seamlessly.",
            tags: ["Clean desk & hub", "Fast charging"],
            session: "CHG-9620",
            station: "Station A2",
            timeAgo: "1 week ago",
            acknowledged: true,
            vendorReply: "Appreciate your visit Amit! Hope your devices stayed fully powered."
        },
        {
            id: "rev-seed-4",
            author: "Sneha P.",
            avatar: "SP",
            dateText: "✓ Verified device charge • 2 weeks ago",
            rating: 4,
            comment: "Charging station worked well without interruptions. Fast-charged my mobile from 15% to 80% while having breakfast.",
            tags: ["Easy to carry / plug", "Helpful vendor"],
            session: "CHG-9511",
            station: "Station A1",
            timeAgo: "2 weeks ago",
            acknowledged: false
        }
    ]
};

// Global Application State
let appData = loadAppData();
let currentRating = 0;
let activeVendorFilter = "all";

// Rating descriptions matching device battery charge status: Dark Red -> Red -> Orange -> Yellow -> Green
const ratingDescriptions = {
    1: "1 out of 5 stars — Poor (Slow Charging / Cable Fault)",
    2: "2 out of 5 stars — Fair (Slow Speed / Intermittent Connection)",
    3: "3 out of 5 stars — Good (Standard Expected Charging)",
    4: "4 out of 5 stars — Very Good (Fast, Reliable Multi-Device Charging)",
    5: "5 out of 5 stars — Excellent! (100% Rapid Full Charge / Super Fast PD) ⚡"
};

// Visual attributes for star levels & battery status pills in Dark Theme
const chargePillData = {
    1: { percent: "20%", text: "20% Critical", color: "#8b151b", bg: "rgba(139, 21, 27, 0.22)", border: "rgba(139, 21, 27, 0.6)" },
    2: { percent: "40%", text: "40% Low", color: "#ef4444", bg: "rgba(239, 68, 68, 0.18)", border: "rgba(239, 68, 68, 0.5)" },
    3: { percent: "60%", text: "60% Half Charge", color: "#f97316", bg: "rgba(249, 115, 22, 0.18)", border: "rgba(249, 115, 22, 0.5)" },
    4: { percent: "80%", text: "80% Good Charge", color: "#eab308", bg: "rgba(234, 179, 8, 0.18)", border: "rgba(234, 179, 8, 0.5)" },
    5: { percent: "100%", text: "100% Full Charge ⚡", color: "#00d068", bg: "rgba(0, 208, 104, 0.18)", border: "rgba(0, 208, 104, 0.55)" }
};

/**
 * Load application state from localStorage or initialize with seed data
 */
function loadAppData() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.ratingsCount && parsed.reviews) {
                return parsed;
            }
        }
    } catch (e) {
        console.warn("Could not load from localStorage, using defaults", e);
    }
    return JSON.parse(JSON.stringify(DEFAULT_DEMO_DATA));
}

/**
 * Save current application state to localStorage
 */
function saveAppData() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    } catch (e) {
        console.warn("Could not save to localStorage", e);
    }
}

/**
 * Check backend connection to Python & SQLite server
 */
async function checkBackendConnection() {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);

        const response = await fetch("/api/health", {
            method: "GET",
            headers: { "Accept": "application/json" },
            signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (response.ok) {
            const data = await response.json();
            if (data.status === "ok") {
                isBackendConnected = true;
                updateDbStatusPill(true, "SQLite DB Active", "Connected to chargr.db via Python HTTP Server (Port 5000)");
                await syncFromDatabase();
                return;
            }
        }
    } catch (err) {
        // Fallback to localStorage mode quietly
    }

    isBackendConnected = false;
    updateDbStatusPill(false, "LocalStorage Mode", "Standalone Mode (Click start_server.bat to enable Python & SQLite DB)");
    renderAllViews();
}

/**
 * Synchronize reviews and statistics from SQLite database
 */
async function syncFromDatabase() {
    try {
        const [reviewsRes, metricsRes] = await Promise.all([
            fetch("/api/reviews"),
            fetch("/api/metrics")
        ]);

        if (reviewsRes.ok && metricsRes.ok) {
            const dbReviews = await reviewsRes.json();
            const dbMetrics = await metricsRes.json();

            appData.reviews = dbReviews;
            appData.ratingsCount = dbMetrics.counts;
            appData.tagsCount = dbMetrics.tagsCount;
            saveAppData();
            renderAllViews();
        }
    } catch (e) {
        console.warn("Error syncing from SQLite database:", e);
    }
}

/**
 * Update the Database status indicator pill in the header
 */
function updateDbStatusPill(connected, text, tooltip) {
    const pill = document.getElementById("dbStatusPill");
    const dot = document.getElementById("dbStatusDot");
    const label = document.getElementById("dbStatusText");

    if (dot) {
        dot.className = connected ? "db-dot connected" : "db-dot local";
    }
    if (label) {
        label.innerText = text;
    }
    if (pill) {
        pill.title = tooltip;
    }
}

/**
 * Show Database Information Alert when user clicks the DB pill
 */
function showDbInfoAlert() {
    if (isBackendConnected) {
        alert("⚡ Chargr EV Platform - SQLite Database Connected!\n\n" +
              "• Database Engine: SQLite 3 (chargr.db)\n" +
              "• Backend Server: Python HTTP Server on Port 5000\n" +
              "• Endpoints: /api/reviews, /api/metrics, /api/vendor/login\n" +
              "• State: All reviews, ratings, and vendor responses are stored permanently in your SQLite database.");
    } else {
        alert("💾 Chargr EV Platform - LocalStorage Mode Active\n\n" +
              "The prototype is running in standalone mode using browser localStorage.\n\n" +
              "To connect to the SQLite database:\n" +
              "1. Double-click 'start_server.bat' (or run 'python app.py')\n" +
              "2. Open http://localhost:5000 in your browser\n\n" +
              "Both modes are 100% functional and interactive!");
    }
}

/**
 * Reset demonstration data back to default sample reviews
 */
async function resetDemoData() {
    if (confirm("Reset demonstration data back to initial sample reviews?")) {
        if (isBackendConnected) {
            try {
                const res = await fetch("/api/reset", { method: "POST" });
                if (res.ok) {
                    await syncFromDatabase();
                }
            } catch (e) {
                console.warn("Could not reset backend database:", e);
            }
        }

        appData = JSON.parse(JSON.stringify(DEFAULT_DEMO_DATA));
        saveAppData();
        resetReviewForm();
        renderAllViews();
        alert("Demonstration data has been reset to default values.");
    }
}

/**
 * Compute statistical metrics from current rating distributions
 */
function computeMetrics() {
    const counts = appData.ratingsCount || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    const total = (counts[1] || 0) + (counts[2] || 0) + (counts[3] || 0) + (counts[4] || 0) + (counts[5] || 0);
    const sum = (1 * (counts[1] || 0)) + (2 * (counts[2] || 0)) + (3 * (counts[3] || 0)) + (4 * (counts[4] || 0)) + (5 * (counts[5] || 0));
    const average = total > 0 ? (sum / total) : 0;
    const averageFormatted = average.toFixed(1);
    const batteryPercent = Math.min(100, Math.round((average / 5) * 100));

    // Positive satisfaction (4 or 5 stars)
    const positiveCount = (counts[4] || 0) + (counts[5] || 0);
    const satisfactionRate = total > 0 ? Math.round((positiveCount / total) * 100) : 0;

    return {
        total,
        average,
        averageFormatted,
        batteryPercent,
        satisfactionRate,
        counts
    };
}


/* ==========================================================================
   SMOOTH 3.5-SECOND OPENING SEQUENCE CONTROLLER
   - 0.0s – 1.0s: Electric current beam travels smoothly up from the bottom into central battery
   - 1.0s – 2.8s: Battery charges 0% -> 100% in glowing emerald green with clean digital counter
   - 2.8s – 3.2s: Upon hitting 100%, battery pulses cleanly
   - 3.2s – 3.5s: Screen seamlessly transitions (fades out) into completed session review layout
   ========================================================================== */

let openingSeqTimerIds = [];
let openingSeqRafId = null;

function clearOpeningSequenceTimers() {
    openingSeqTimerIds.forEach(id => clearTimeout(id));
    openingSeqTimerIds = [];
    if (openingSeqRafId) {
        cancelAnimationFrame(openingSeqRafId);
        openingSeqRafId = null;
    }
}

function initOpeningSequence() {
    const overlay = document.getElementById("openingSequenceOverlay");
    const channel = document.getElementById("seqCurrentChannel");
    const beam = document.getElementById("seqCurrentBeam");
    const spark = document.getElementById("seqPortSpark");
    const casing = document.getElementById("seqBatteryCasing");
    const fill = document.getElementById("seqBatteryFill");
    const counter = document.getElementById("seqCounterNum");
    const voltTag = document.getElementById("seqVoltageTag");
    const shockwave = document.getElementById("seqBatteryShockwave");

    if (!overlay) return;

    clearOpeningSequenceTimers();

    // 0.0s: Reset initial state - screen starts clean in deep matte obsidian
    overlay.classList.remove("fade-out", "hidden");
    if (channel) channel.classList.remove("active");
    if (beam) {
        beam.classList.remove("surging");
        void beam.offsetWidth;
    }
    if (spark) spark.classList.remove("active");
    if (casing) casing.classList.remove("pulse-clean");
    if (shockwave) shockwave.classList.remove("active");
    if (fill) fill.style.width = "0%";
    if (counter) counter.innerText = "0%";
    if (voltTag) {
        voltTag.innerText = "⚡ INITIATING HIGH-VOLTAGE CURRENT...";
        voltTag.style.color = "var(--primary-green)";
    }

    // 0.05s – 0.75s: High-voltage electric current shoots up with a smooth slow pull from bottom into battery
    openingSeqTimerIds.push(setTimeout(function() {
        if (channel) channel.classList.add("active");
        if (beam) beam.classList.add("surging");
    }, 50));

    // 0.75s: Current contacts battery base -> Port Spark flares with gentle glow!
    openingSeqTimerIds.push(setTimeout(function() {
        if (spark) spark.classList.add("active");
        if (voltTag) voltTag.innerText = "⚡ 20.2V • 65W FAST PD (CONNECTED)";
    }, 750));

    // 0.85s – 2.35s: Smooth slow pull charging from 0% to 100% (1.5s duration)
    openingSeqTimerIds.push(setTimeout(function() {
        const startTime = performance.now();
        const duration = 1500; // Smooth slow pull duration

        function tick(now) {
            const elapsed = now - startTime;
            const progress = Math.min(1, elapsed / duration);
            // Smooth ease-out cubic curve for slow pull momentum
            const eased = 1 - Math.pow(1 - progress, 3);
            const pct = Math.min(100, Math.floor(eased * 100));

            if (fill) fill.style.width = pct + "%";
            if (counter) counter.innerText = pct + "%";

            if (pct >= 35 && pct < 80 && voltTag) {
                voltTag.innerText = "⚡ 65W GAIN PD (CONTINUOUS CURRENT)";
            } else if (pct >= 80 && pct < 100 && voltTag) {
                voltTag.innerText = "⚡ 100W TURBO PD (TOPPING OFF)";
            }

            if (progress < 1) {
                openingSeqRafId = requestAnimationFrame(tick);
            } else {
                if (fill) fill.style.width = "100%";
                if (counter) counter.innerText = "100%";
            }
        }
        openingSeqRafId = requestAnimationFrame(tick);
    }, 850));

    // 2.35s: 100% Full Charge -> Radial shockwave burst & clean battery pulse
    openingSeqTimerIds.push(setTimeout(function() {
        if (shockwave) {
            shockwave.classList.remove("active");
            void shockwave.offsetWidth;
            shockwave.classList.add("active");
        }
        if (casing) {
            casing.classList.remove("pulse-clean");
            void casing.offsetWidth;
            casing.classList.add("pulse-clean");
        }
        if (spark) spark.classList.remove("active");
        if (voltTag) {
            voltTag.innerText = "✓ 100% FULL CHARGE COMPLETE ⚡";
            voltTag.style.color = "#00d068";
        }
        // Current beam powers down as battery hits 100%
        if (beam) beam.classList.remove("surging");
    }, 2350));

    // 2.70s: Seamless slow pull fade out into completed session review layout
    openingSeqTimerIds.push(setTimeout(function() {
        overlay.classList.add("fade-out");
    }, 2700));

    // 2.95s: Fully hide overlay and glide open the Review Modal with a slow pull
    openingSeqTimerIds.push(setTimeout(function() {
        overlay.classList.add("hidden");
        overlay.classList.remove("fade-out");
        // Pop open the review modal smoothly right after charging completes
        openReviewModal();
    }, 2950));
}

function skipOpeningSequence() {
    clearOpeningSequenceTimers();
    const overlay = document.getElementById("openingSequenceOverlay");
    const channel = document.getElementById("seqCurrentChannel");
    const beam = document.getElementById("seqCurrentBeam");
    const spark = document.getElementById("seqPortSpark");

    if (channel) channel.classList.remove("active");
    if (beam) beam.classList.remove("surging");
    if (spark) spark.classList.remove("active");

    if (overlay) {
        overlay.classList.add("hidden");
        overlay.classList.remove("fade-out");
    }
    // Directly open review modal when skipped
    openReviewModal();
}

/* ==========================================================================
   CLEAN SPLIT-VIEW RATING & SUBMISSION CONTROLLER
   - Interactive star rating (clean 1-5, no wire conduit)
   - Tag toggles
   - Optional note textarea with character counter
   - Diagonal arrow action button ("Submit feedback ↗")
   - In-card success state with "Charge Another Device"
   ========================================================================== */

let cleanSelectedRating = 0;

function rateClean(num) {
    cleanSelectedRating = num;
    const starBtns = document.querySelectorAll("#cleanStarContainer .clean-star-btn");
    starBtns.forEach(function(btn, idx) {
        if (idx < num) {
            btn.classList.add("selected");
            btn.classList.remove("hovered");
        } else {
            btn.classList.remove("selected");
            btn.classList.remove("hovered");
        }
    });

    const label = document.getElementById("cleanRatingLabel");
    if (label) {
        const descriptions = {
            1: "1.0 / 5.0 — Poor (Cable/Speed Fault)",
            2: "2.0 / 5.0 — Fair (Slow Charging)",
            3: "3.0 / 5.0 — Good (Standard Charge)",
            4: "4.0 / 5.0 — Very Good (Fast PD)",
            5: "5.0 / 5.0 — Excellent! (100% Rapid Full Charge) ⚡"
        };
        label.innerText = descriptions[num] || `${num}.0 / 5.0 Rated`;
        label.style.color = "#00e676";
    }

    const err = document.getElementById("cleanRatingError");
    if (err) err.style.display = "none";
}

function hoverClean(num) {
    const starBtns = document.querySelectorAll("#cleanStarContainer .clean-star-btn");
    starBtns.forEach(function(btn, idx) {
        if (idx < num) {
            btn.classList.add("hovered");
        } else {
            btn.classList.remove("hovered");
        }
    });
}

function resetCleanHover() {
    const starBtns = document.querySelectorAll("#cleanStarContainer .clean-star-btn");
    starBtns.forEach(function(btn, idx) {
        btn.classList.remove("hovered");
        if (idx < cleanSelectedRating) {
            btn.classList.add("selected");
        } else {
            btn.classList.remove("selected");
        }
    });
}

function toggleTagChip(btn) {
    btn.classList.toggle("selected");
}

function updateCleanCharCount(textarea) {
    const counter = document.getElementById("cleanCharCount");
    if (counter) {
        counter.innerText = `${textarea.value.length} / 300`;
    }
}

async function handleSplitReviewSubmit(e) {
    if (e) e.preventDefault();

    const err = document.getElementById("cleanRatingError");
    if (cleanSelectedRating === 0) {
        if (err) err.style.display = "block";
        return;
    }
    if (err) err.style.display = "none";

    const submitBtn = document.getElementById("submitFeedbackBtn");
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Saving...</span>`;
    }

    // Collect tags
    const selectedChips = document.querySelectorAll("#cleanFeedbackTags .tag-chip-btn.selected");
    const tags = [];
    selectedChips.forEach(chip => {
        const tag = chip.getAttribute("data-tag") || chip.innerText.replace("✓", "").trim();
        tags.push(tag);
    });

    // Collect note
    const commentInput = document.getElementById("cleanCommentInput");
    const comment = commentInput ? commentInput.value.trim() : "";

    // Show In-Card Success Confirmation
    const form = document.getElementById("splitReviewForm");
    const cardSuccess = document.getElementById("cardSuccessState");
    const submittedStarDisp = document.getElementById("submittedStarDisp");
    const submittedTagsDisp = document.getElementById("submittedTagsDisp");

    if (form && cardSuccess) {
        form.style.display = "none";
        cardSuccess.style.display = "block";

        if (submittedStarDisp) {
            let s = "";
            for (let i = 0; i < 5; i++) {
                s += i < cleanSelectedRating ? "★" : "☆";
            }
            submittedStarDisp.innerText = s;
        }

        if (submittedTagsDisp) {
            submittedTagsDisp.innerText = tags.length > 0 ? tags.join(" • ") : "Verified 100% Full Charge";
        }
    }

    // Prepare Review Object
    const newReview = {
        id: "rev-" + Date.now(),
        author: "Verified Customer (You)",
        avatar: "Ch",
        dateText: "✓ Verified charging session • Just now",
        rating: cleanSelectedRating,
        comment: comment || "Verified session completed successfully. Customer left a positive rating.",
        tags: tags,
        session: "CHG-9821",
        station: "Station A2",
        timeAgo: "Just now",
        isUserSubmitted: true,
        acknowledged: false
    };

    // If SQLite Backend is connected, persist via REST API
    if (isBackendConnected) {
        try {
            const response = await fetch("/api/reviews", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    rating: cleanSelectedRating,
                    comment: newReview.comment,
                    tags: tags,
                    session: newReview.session,
                    station: newReview.station,
                    author: newReview.author
                })
            });

            if (response.ok) {
                const resData = await response.json();
                if (resData.reviewId) newReview.id = resData.reviewId;
                if (resData.metrics) {
                    appData.ratingsCount = resData.metrics.counts;
                    appData.tagsCount = resData.metrics.tagsCount;
                }
            }
        } catch (err) {
            console.warn("Backend submit error, fallback to local storage:", err);
        }
    } else {
        appData.ratingsCount[cleanSelectedRating] = (appData.ratingsCount[cleanSelectedRating] || 0) + 1;
        tags.forEach(t => {
            appData.tagsCount[t] = (appData.tagsCount[t] || 0) + 1;
        });
    }

    appData.reviews.unshift(newReview);
    saveAppData();
    renderAllViews();

    // Populate Post-Submit Summary Card below
    const postSubmitCard = document.getElementById("submittedReviewSummaryCard");
    const postSubmitStars = document.getElementById("postSubmitStars");
    const postSubmitScore = document.getElementById("postSubmitScore");
    const postSubmitTags = document.getElementById("postSubmitTagsContainer");
    const postSubmitComment = document.getElementById("postSubmitCommentText");

    if (postSubmitCard) {
        if (postSubmitStars) {
            let s = "";
            for (let i = 0; i < 5; i++) s += i < cleanSelectedRating ? "★" : "☆";
            postSubmitStars.innerText = s;
        }
        if (postSubmitScore) {
            postSubmitScore.innerText = `${cleanSelectedRating}.0 / 5.0 — Verified Feedback`;
        }
        if (postSubmitTags) {
            if (tags.length > 0) {
                postSubmitTags.innerHTML = tags.map(t => `<span class="submitted-tag-pill">${escapeHTML(t)}</span>`).join("");
                postSubmitTags.style.display = "flex";
            } else {
                postSubmitTags.style.display = "none";
            }
        }
        if (postSubmitComment) {
            if (comment.length > 0) {
                postSubmitComment.innerText = `"${comment}"`;
                postSubmitComment.style.display = "block";
            } else {
                postSubmitComment.style.display = "none";
            }
        }
        postSubmitCard.style.display = "block";
    }

    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Submit feedback</span><span class="diagonal-arrow">↗</span>`;
    }
}

function restartChargingSession() {
    cleanSelectedRating = 0;
    const form = document.getElementById("splitReviewForm");
    const cardSuccess = document.getElementById("cardSuccessState");
    const label = document.getElementById("cleanRatingLabel");
    const counter = document.getElementById("cleanCharCount");
    const commentInput = document.getElementById("cleanCommentInput");

    if (form) {
        form.reset();
        form.style.display = "block";
    }
    if (cardSuccess) cardSuccess.style.display = "none";
    if (label) {
        label.innerText = "Select rating";
        label.style.color = "var(--primary-green)";
    }
    if (counter) counter.innerText = "0 / 300";
    if (commentInput) commentInput.value = "";

    const starBtns = document.querySelectorAll("#cleanStarContainer .clean-star-btn");
    starBtns.forEach(btn => btn.classList.remove("selected", "hovered"));

    const tagChips = document.querySelectorAll("#cleanFeedbackTags .tag-chip-btn");
    tagChips.forEach((chip, idx) => {
        if (idx < 2) chip.classList.add("selected");
        else chip.classList.remove("selected");
    });

    initOpeningSequence();
}

/* ==========================================================================
   POPUP REVIEW MODAL & REAL-TIME SIDE BATTERY CONTROLLER
   - Rate in popup (1-5 stars)
   - Real-time side battery synchronization (fill, wattage, percentage, color)
   - Tag toggles and comment counter
   - Submission to SQLite DB / localStorage
   - Update receipt verified feedback status
   - Single-active section switcher (Nearby Points, About Chargr, Services)
   - Charge Again action with sequence replay
   ========================================================================== */

let popupSelectedRating = 0;

// High-precision battery levels and wattage tiers matching ratings
const popupBatteryLevels = {
    0: { pct: "0%", watt: "STANDBY", color: "var(--primary-green)", label: "Select rating" },
    1: { pct: "20%", watt: "10W / 5V Critical", color: "#ef4444", label: "1.0 / 5.0 — Poor (Slow charging or cable fault)" },
    2: { pct: "40%", watt: "18W / 9V Low", color: "#f97316", label: "2.0 / 5.0 — Fair (Slow charge rate)" },
    3: { pct: "60%", watt: "45W / 15V Standard", color: "#eab308", label: "3.0 / 5.0 — Good (Standard desktop hub charge)" },
    4: { pct: "80%", watt: "65W / 20V Fast PD", color: "#69f0ae", label: "4.0 / 5.0 — Very Good (Fast multi-device charge)" },
    5: { pct: "100%", watt: "100W Ultra PD ⚡", color: "#00d068", label: "5.0 / 5.0 — Excellent! (100% Rapid Full Charge) ⚡" }
};

function updatePopupBatteryUI(num) {
    const fill = document.getElementById("popupBatteryFill");
    const pct = document.getElementById("popupBatteryPct");
    const wattage = document.getElementById("popupBatteryWattage");
    const label = document.getElementById("popupRatingLabel");
    const data = popupBatteryLevels[num] || popupBatteryLevels[0];

    if (fill) {
        fill.style.width = data.pct;
        fill.style.backgroundColor = num === 0 ? "rgba(255, 255, 255, 0.15)" : data.color;
        fill.style.boxShadow = num === 0 ? "none" : `0 0 12px ${data.color}`;
    }
    if (pct) pct.innerText = data.pct;
    if (wattage) {
        wattage.innerText = data.watt;
        wattage.style.color = num === 0 ? "var(--text-muted)" : data.color;
    }
    if (label) {
        label.innerText = data.label;
        label.style.color = num === 0 ? "var(--primary-green)" : data.color;
    }
}

function rateInPopup(num) {
    popupSelectedRating = num;
    const starBtns = document.querySelectorAll("#popupStarContainer .clean-star-btn");
    starBtns.forEach(function(btn, idx) {
        if (idx < num) {
            btn.classList.add("selected");
            btn.classList.remove("hovered");
        } else {
            btn.classList.remove("selected");
            btn.classList.remove("hovered");
        }
    });

    updatePopupBatteryUI(num);

    const err = document.getElementById("popupRatingError");
    if (err) err.style.display = "none";
}

function hoverInPopup(num) {
    const starBtns = document.querySelectorAll("#popupStarContainer .clean-star-btn");
    starBtns.forEach(function(btn, idx) {
        if (idx < num) {
            btn.classList.add("hovered");
        } else {
            btn.classList.remove("hovered");
        }
    });
    updatePopupBatteryUI(num);
}

function resetHoverInPopup() {
    const starBtns = document.querySelectorAll("#popupStarContainer .clean-star-btn");
    starBtns.forEach(function(btn, idx) {
        btn.classList.remove("hovered");
        if (idx < popupSelectedRating) {
            btn.classList.add("selected");
        } else {
            btn.classList.remove("selected");
        }
    });
    updatePopupBatteryUI(popupSelectedRating);
}

function updatePopupCharCount(textarea) {
    const counter = document.getElementById("popupCharCount");
    if (counter) {
        counter.innerText = `${textarea.value.length} / 300`;
    }
}

async function handlePopupReviewSubmit(e) {
    if (e) e.preventDefault();

    const err = document.getElementById("popupRatingError");
    if (popupSelectedRating === 0) {
        if (err) err.style.display = "block";
        return;
    }
    if (err) err.style.display = "none";

    const submitBtn = document.getElementById("popupSubmitBtn");
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Saving...</span>`;
    }

    // Collect tags
    const selectedChips = document.querySelectorAll("#popupFeedbackTags .tag-chip-btn.selected");
    const tags = [];
    selectedChips.forEach(chip => {
        const tag = chip.getAttribute("data-tag") || chip.innerText.replace("✓", "").trim();
        tags.push(tag);
    });

    // Collect note
    const commentInput = document.getElementById("popupCommentInput");
    const comment = commentInput ? commentInput.value.trim() : "";

    // Prepare Review Object
    const newReview = {
        id: "rev-" + Date.now(),
        author: "Verified Customer (You)",
        avatar: "Ch",
        dateText: "✓ Verified charging session • Just now",
        rating: popupSelectedRating,
        comment: comment || "Verified session completed at Green Café. Customer provided positive feedback.",
        tags: tags,
        session: "CHG-9821",
        station: "Station A2",
        timeAgo: "Just now",
        isUserSubmitted: true,
        acknowledged: false
    };

    // Update receipt status bar text with glowing highlighted gold stars
    const receiptFeedbackText = document.getElementById("receiptFeedbackText");
    if (receiptFeedbackText) {
        let starStr = "";
        for (let i = 0; i < 5; i++) starStr += i < popupSelectedRating ? "★" : "☆";
        const tagsStr = tags.length > 0 ? " • " + tags.slice(0, 2).join(" • ") : "";
        receiptFeedbackText.innerHTML = `Feedback Recorded: <strong style="color: #facc15; text-shadow: 0 0 10px rgba(250, 204, 21, 0.7);">${starStr} (${popupSelectedRating}.0 / 5.0)</strong>${tagsStr}`;
    }

    // Persist to SQLite Backend if connected, or LocalStorage
    if (isBackendConnected) {
        try {
            const response = await fetch("/api/reviews", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    rating: popupSelectedRating,
                    comment: newReview.comment,
                    tags: tags,
                    session: newReview.session,
                    station: newReview.station,
                    author: newReview.author
                })
            });

            if (response.ok) {
                const resData = await response.json();
                if (resData.reviewId) newReview.id = resData.reviewId;
                if (resData.metrics) {
                    appData.ratingsCount = resData.metrics.counts;
                    appData.tagsCount = resData.metrics.tagsCount;
                }
            }
        } catch (err) {
            console.warn("Backend submit error, fallback to local storage:", err);
        }
    } else {
        appData.ratingsCount[popupSelectedRating] = (appData.ratingsCount[popupSelectedRating] || 0) + 1;
        tags.forEach(t => {
            appData.tagsCount[t] = (appData.tagsCount[t] || 0) + 1;
        });
    }

    appData.reviews.unshift(newReview);
    saveAppData();
    renderAllViews();

    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Submit feedback</span><span class="diagonal-arrow">↗</span>`;
    }

    // Smooth celebratory glide-out of modal
    const modalDialog = document.getElementById("reviewModalDialog");
    if (modalDialog) {
        modalDialog.classList.add("modal-success-glide-out");
    }

    // Instant toast confirmation
    showToastNotification(`✓ Payment Verified • ₹10.00 • Feedback Saved! ⚡`);

    // Seamlessly transition from popup to completion page celebration
    setTimeout(() => {
        closeReviewModal();
        if (modalDialog) modalDialog.classList.remove("modal-success-glide-out");
        playCompletionCelebration();
    }, 280);
}

/**
 * Trigger an inward glow and a soft scale jump (scale(1.03)) with spring physics on click
 */
function createTabRipple(button, event) {
    if (!button) return;

    // Trigger inward glow and soft scale jump (scale(1.03)) with spring physics
    triggerSpringClickEffect(button);

    // Trigger vibrant micro-sparks on button click
    createButtonSparks(button, event);

    const circle = document.createElement("span");
    const diameter = Math.max(button.clientWidth, button.clientHeight, 40);
    const radius = diameter / 2;
    const rect = button.getBoundingClientRect();

    circle.style.width = circle.style.height = `${diameter}px`;
    const clientX = (event && event.clientX) ? event.clientX : rect.left + rect.width / 2;
    const clientY = (event && event.clientY) ? event.clientY : rect.top + rect.height / 2;

    circle.style.left = `${clientX - rect.left - radius}px`;
    circle.style.top = `${clientY - rect.top - radius}px`;
    circle.classList.add("tab-click-ripple");

    const existing = button.querySelector(".tab-click-ripple");
    if (existing) existing.remove();
    button.appendChild(circle);

    setTimeout(() => circle.remove(), 600);
}

/**
 * Trigger inward glow & soft scale jump (scale(1.03)) with spring physics
 */
function triggerSpringClickEffect(element) {
    if (!element) return;

    // Spring physics scale(1.03) jump
    element.classList.remove("btn-clicked-pop");
    void element.offsetWidth; // force reflow
    element.classList.add("btn-clicked-pop");
    setTimeout(() => element.classList.remove("btn-clicked-pop"), 480);

    // High-intensity inward glow flash overlay
    const existingGlow = element.querySelector(".inward-glow-effect");
    if (existingGlow) existingGlow.remove();

    const inwardGlow = document.createElement("span");
    inwardGlow.className = "inward-glow-effect";
    inwardGlow.setAttribute("aria-hidden", "true");
    element.appendChild(inwardGlow);
    setTimeout(() => inwardGlow.remove(), 500);
}

/**
 * Burst 10 electric micro-sparks directly radiating from the clicked button
 */
function createButtonSparks(button, event) {
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const originX = (event && event.clientX) ? event.clientX : rect.left + rect.width / 2;
    const originY = (event && event.clientY) ? event.clientY : rect.top + rect.height / 2;

    const sparkWrap = document.createElement("div");
    sparkWrap.className = "tab-spark-wrap";
    sparkWrap.setAttribute("aria-hidden", "true");
    document.body.appendChild(sparkWrap);

    const colors = ["#00d068", "#ffffff", "#6ee7b7", "#34d399"];
    const count = 10;
    for (let i = 0; i < count; i++) {
        const spark = document.createElement("span");
        spark.className = "tab-micro-spark";
        const angle = (Math.PI * 2 / count) * i + (Math.random() * 0.4 - 0.2);
        const dist = Math.random() * 38 + 24;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist;
        const size = Math.random() * 4 + 3;

        spark.style.setProperty("--dx", `${dx}px`);
        spark.style.setProperty("--dy", `${dy}px`);
        spark.style.width = `${size}px`;
        spark.style.height = `${size}px`;
        spark.style.background = colors[i % colors.length];
        spark.style.left = `${originX}px`;
        spark.style.top = `${originY + window.scrollY}px`;

        sparkWrap.appendChild(spark);
    }
    setTimeout(() => sparkWrap.remove(), 650);
}

/**
 * Lightweight celebration energy sparks radiating when feedback is submitted
 */
function createCelebrationSparks() {
    const hudCard = document.querySelector(".og-hud-card");
    if (!hudCard) return;
    const rect = hudCard.getBoundingClientRect();

    const sparkContainer = document.createElement("div");
    sparkContainer.className = "celebration-sparks-wrap";
    sparkContainer.setAttribute("aria-hidden", "true");
    document.body.appendChild(sparkContainer);

    const colors = ["#00d068", "#ffffff", "#34d399", "#a7f3d0", "#ffffff"];
    const count = 28;

    const originX = rect.left + rect.width / 2;
    const originY = rect.top + window.scrollY + rect.height / 3;

    for (let i = 0; i < count; i++) {
        const spark = document.createElement("span");
        spark.className = "celebration-spark";
        const color = colors[Math.floor(Math.random() * colors.length)];
        const size = Math.random() * 7 + 4;
        const angle = Math.random() * Math.PI * 2;
        const velocity = Math.random() * 160 + 80;
        const dx = Math.cos(angle) * velocity;
        const dy = Math.sin(angle) * velocity - 70;
        const rot = Math.random() * 360;

        spark.style.setProperty("--dx", `${dx}px`);
        spark.style.setProperty("--dy", `${dy}px`);
        spark.style.setProperty("--rot", `${rot}deg`);
        spark.style.width = `${size}px`;
        spark.style.height = `${size}px`;
        spark.style.background = color;
        spark.style.left = `${originX}px`;
        spark.style.top = `${originY}px`;

        sparkContainer.appendChild(spark);
    }

    setTimeout(() => {
        sparkContainer.remove();
    }, 1500);
}

/**
 * Play the cinematic completion celebration entrance animation on the hero page
 */
function playCompletionCelebration() {
    const heroContent = document.querySelector(".og-hero-content");
    if (heroContent) {
        heroContent.classList.remove("celebrate-entry");
        void heroContent.offsetWidth; // trigger reflow
        heroContent.classList.add("celebrate-entry");
    }

    createCelebrationSparks();

    // Reset all tabs & sections so ONLY options are shown
    hideAllHubSections();

    // Smoothly scroll to the very top so customer sees celebration & options clearly
    window.scrollTo({ top: 0, behavior: "smooth" });
}

/**
 * Hide all hub content sections (returns to clean options-only view)
 */
function hideAllHubSections() {
    const tabNearby = document.getElementById("tabNearby");
    const tabAbout = document.getElementById("tabAbout");
    const tabServices = document.getElementById("tabServices");

    const nearbySection = document.getElementById("nearbyPointsSection");
    const aboutSection = document.getElementById("aboutChargrSection");
    const servicesSection = document.getElementById("servicesSection");
    const receiptCard = document.getElementById("sessionReceiptCard");

    // Deactivate all tab buttons
    if (tabNearby) tabNearby.classList.remove("active");
    if (tabAbout) tabAbout.classList.remove("active");
    if (tabServices) tabServices.classList.remove("active");

    // Smoothly hide sliding active tab pill indicator
    updateSlidingActivePill(null);

    // Hide all content sections & receipt so ZERO unrequested details show
    if (nearbySection) nearbySection.classList.remove("active-tab", "collapsing");
    if (aboutSection) aboutSection.classList.remove("active-tab", "collapsing");
    if (servicesSection) servicesSection.classList.remove("active-tab", "collapsing");
    if (receiptCard) receiptCard.style.display = "none";
}

/**
 * Framer Motion layoutId-style Sliding Active Tab Pill
 * Smoothly translates and morphs width/height between option tabs
 */
function updateSlidingActivePill(activeBtn) {
    const pill = document.getElementById("slidingActivePill");
    const container = document.getElementById("sessionNavStrip");
    if (!pill || !container) return;

    if (!activeBtn) {
        pill.classList.remove("visible");
        return;
    }

    const containerRect = container.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();

    const x = btnRect.left - containerRect.left;
    const y = btnRect.top - containerRect.top;

    pill.style.width = `${btnRect.width}px`;
    pill.style.height = `${btnRect.height}px`;
    pill.style.setProperty("--pill-x", `${x}px`);
    pill.style.setProperty("--pill-y", `${y}px`);
    pill.classList.add("visible");
}

/**
 * Sliding Step Pill Indicator for "How It Works" 01/02/03 steps
 */
function updateSlidingStepPill(activeStep) {
    const pill = document.getElementById("slidingStepPill");
    const container = document.getElementById("ogStepsList");
    if (!pill || !container || !activeStep) return;

    const containerRect = container.getBoundingClientRect();
    const stepRect = activeStep.getBoundingClientRect();

    const x = stepRect.left - containerRect.left;
    const y = stepRect.top - containerRect.top;

    pill.style.width = `${stepRect.width}px`;
    pill.style.height = `${stepRect.height}px`;
    pill.style.setProperty("--step-pill-x", `${x}px`);
    pill.style.setProperty("--step-pill-y", `${y}px`);
    pill.classList.add("visible");
}

/**
 * Step selection handler: glides the background capsule between steps 01, 02, and 03
 */
function selectStepItem(stepElement, stepNum) {
    if (!stepElement) return;
    const stepsList = document.getElementById("ogStepsList");
    if (!stepsList) return;

    stepsList.querySelectorAll(".og-step-item").forEach(item => item.classList.remove("active"));
    stepElement.classList.add("active");

    updateSlidingStepPill(stepElement);

    // Dynamic sticker animation corresponding to step
    const stickerCircle = document.querySelector(".sticker-circle-display svg");
    if (stickerCircle) {
        stickerCircle.style.transition = "transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)";
        stickerCircle.style.transform = stepNum === 1 
            ? "scale(1.08) rotate(6deg)" 
            : (stepNum === 2 ? "scale(1.15) rotate(-8deg)" : "scale(1.12) rotate(2deg)");
        setTimeout(() => { if (stickerCircle) stickerCircle.style.transform = ""; }, 450);
    }
}

/**
 * Sliding Pill for Header Nav Capsule
 */
function updateSlidingNavPill(activeLink) {
    const pill = document.getElementById("slidingNavPill");
    const container = document.getElementById("ogNavCapsule");
    if (!pill || !container) return;

    if (!activeLink) {
        pill.classList.remove("visible");
        return;
    }

    const containerRect = container.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();

    const x = linkRect.left - containerRect.left;
    const y = linkRect.top - containerRect.top;

    pill.style.width = `${linkRect.width}px`;
    pill.style.height = `${linkRect.height}px`;
    pill.style.setProperty("--nav-pill-x", `${x}px`);
    pill.style.setProperty("--nav-pill-y", `${y}px`);
    pill.classList.add("visible");
}

// Keep sliding pills perfectly positioned during window resize or mobile orientation changes
let resizeDebounceTimer = null;
window.addEventListener("resize", function() {
    clearTimeout(resizeDebounceTimer);
    resizeDebounceTimer = setTimeout(function() {
        const activeTab = document.querySelector(".session-nav-strip .og-tab.active");
        if (activeTab) updateSlidingActivePill(activeTab);

        const activeStep = document.querySelector("#ogStepsList .og-step-item.active");
        if (activeStep) updateSlidingStepPill(activeStep);

        const activeNav = document.querySelector(".og-nav-capsule .og-nav-link.active");
        if (activeNav) updateSlidingNavPill(activeNav);
    }, 60);
});

/**
 * Single-Active Section Switcher with Tactile Button Ripples & Smooth Slow-Pull Easing
 * Ensures ONLY the clicked section appears (no vertical piling of sections).
 * If the clicked option is already open, tapping it toggles it closed back to options-only view with a smooth collapse.
 */
function switchHubTab(tabName, event) {
    const tabBtn = (event && event.currentTarget && event.currentTarget.classList.contains("og-tab")) 
        ? event.currentTarget 
        : document.getElementById(tabName === "nearby" ? "tabNearby" : (tabName === "about" ? "tabAbout" : "tabServices"));

    if (tabBtn) {
        createTabRipple(tabBtn, event);
    }

    // Update header nav capsule sliding pill if invoked from header
    if (event && event.currentTarget && event.currentTarget.classList.contains("og-nav-link")) {
        updateSlidingNavPill(event.currentTarget);
    }

    const tabNearby = document.getElementById("tabNearby");
    const tabAbout = document.getElementById("tabAbout");
    const tabServices = document.getElementById("tabServices");

    const nearbySection = document.getElementById("nearbyPointsSection");
    const aboutSection = document.getElementById("aboutChargrSection");
    const servicesSection = document.getElementById("servicesSection");

    // Identify target section and button
    let activeSec = null;
    let activeBtn = null;
    if (tabName === "nearby") { activeSec = nearbySection; activeBtn = tabNearby; }
    else if (tabName === "about") { activeSec = aboutSection; activeBtn = tabAbout; }
    else if (tabName === "services") { activeSec = servicesSection; activeBtn = tabServices; }

    const isAlreadyOpen = activeSec && activeSec.classList.contains("active-tab");

    if (isAlreadyOpen) {
        // Smoothly collapse the open section with an exit animation
        activeSec.classList.add("collapsing");
        if (activeBtn) activeBtn.classList.remove("active");
        updateSlidingActivePill(null);

        setTimeout(() => {
            activeSec.classList.remove("active-tab", "collapsing");
        }, 260);
        return;
    }

    // Reset all tabs & sections first
    hideAllHubSections();

    // Activate the targeted section
    if (activeBtn) {
        activeBtn.classList.add("active");
        updateSlidingActivePill(activeBtn);
    }

    if (activeSec) {
        // Trigger fresh entry animation
        activeSec.classList.remove("collapsing");
        activeSec.classList.add("active-tab");

        // When opening How It Works, initialize step 01 active indicator pill
        if (tabName === "about") {
            setTimeout(() => {
                const activeStep = document.querySelector("#ogStepsList .og-step-item.active") || document.querySelector("#ogStepsList .og-step-item");
                if (activeStep) updateSlidingStepPill(activeStep);
            }, 100);
        }

        // Restart heading glow bar
        const glowBar = activeSec.querySelector(".heading-glow-bar");
        if (glowBar) {
            glowBar.style.animation = "none";
            void glowBar.offsetWidth;
            glowBar.style.animation = "";
        }

        // Smoothly glide camera down so options strip stays pinned in comfortable view above the section
        setTimeout(() => {
            const optionsStrip = document.getElementById("sessionOptionsWrapper");
            if (optionsStrip) {
                const rect = optionsStrip.getBoundingClientRect();
                const scrollTarget = window.pageYOffset + rect.top - 16;
                window.scrollTo({ top: scrollTarget, behavior: "smooth" });
            } else {
                activeSec.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        }, 60);
    }
}

/**
 * Charge Again action: Tactile pulse, resets form, hides sections, and restarts the charging sequence
 */
function chargeAgainAction(event) {
    const btn = (event && event.currentTarget) ? event.currentTarget : document.querySelector(".charge-again-btn");
    if (btn) {
        createTabRipple(btn, event);
        btn.classList.add("charge-surge-active");
    }

    const hudCard = document.querySelector(".og-hud-card");
    if (hudCard) {
        hudCard.classList.add("hud-recharge-surge");
    }

    setTimeout(() => {
        if (btn) btn.classList.remove("charge-surge-active");
        if (hudCard) hudCard.classList.remove("hud-recharge-surge");

        popupSelectedRating = 0;
        const starBtns = document.querySelectorAll("#popupStarContainer .clean-star-btn");
        starBtns.forEach(b => b.classList.remove("selected", "hovered"));
        updatePopupBatteryUI(0);

        const commentInput = document.getElementById("popupCommentInput");
        if (commentInput) commentInput.value = "";
        const counter = document.getElementById("popupCharCount");
        if (counter) counter.innerText = "0 / 300";

        const tagChips = document.querySelectorAll("#popupFeedbackTags .tag-chip-btn");
        tagChips.forEach((chip, idx) => {
            if (idx < 2) chip.classList.add("selected");
            else chip.classList.remove("selected");
        });

        // Close any open content sections so only options are shown
        hideAllHubSections();

        // Smoothly scroll to the very top
        window.scrollTo({ top: 0, behavior: "smooth" });

        // Re-trigger the charging sequence
        initOpeningSequence();
    }, 280);
}

/**
 * 1-Click Copy Transaction ID with instant floating notification
 */
function copyTxnId(txnId) {
    const id = txnId || "CHG-TXN-9821-GC";
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(id).catch(() => {});
    }
    showToastNotification(`✓ Copied <strong>${escapeHTML(id)}</strong> to clipboard!`);
}

/**
 * 1-Click Quick Filter Bar for Nearby Chargr Points (Zero Fluff, Fast Results)
 */
function applyQuickFilter(filterType, btn) {
    const pills = document.querySelectorAll(".nearby-quick-filters .quick-filter-pill");
    pills.forEach(p => p.classList.remove("active"));
    if (btn) btn.classList.add("active");

    const cards = document.querySelectorAll("#nearbyPointsGrid .nearby-card");
    cards.forEach(card => {
        let show = false;
        if (filterType === 'all') {
            show = true;
        } else if (filterType === 'laptop') {
            show = card.getAttribute("data-laptop") === "true";
        } else if (filterType === 'carryable') {
            show = card.getAttribute("data-carryable") === "true";
        } else if (filterType === 'free') {
            const freeCount = parseInt(card.getAttribute("data-free") || "0", 10);
            show = freeCount >= 4;
        }

        card.style.display = show ? "flex" : "none";
    });
}

/**
 * Quick Action from Services tab to locate relevant hubs
 */
function locateServiceHubs(type) {
    switchHubTab('nearby');

    const pills = document.querySelectorAll(".nearby-quick-filters .quick-filter-pill");
    let targetIndex = 0;
    if (type === 'laptop') targetIndex = 1;
    else if (type === 'carryable') targetIndex = 2;

    if (pills && pills[targetIndex]) {
        applyQuickFilter(type, pills[targetIndex]);
    }

    const nearbySec = document.getElementById("nearbyPointsSection");
    if (nearbySec) {
        nearbySec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

/**
 * Reusable Floating Notification Toast
 */
function showToastNotification(htmlMessage) {
    const notif = document.createElement("div");
    notif.className = "realtime-toast";
    notif.innerHTML = `<span>${htmlMessage}</span>`;
    document.body.appendChild(notif);

    setTimeout(() => {
        notif.classList.add("show");
    }, 50);

    setTimeout(() => {
        notif.classList.remove("show");
        setTimeout(() => notif.remove(), 400);
    }, 3200);
}

/**
 * Open external directions in Google Maps for selected café
 */
function openDirections(cafeName) {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cafeName + " Bandra Mumbai")}`;
    window.open(url, "_blank");
}

/**
 * Filter nearby café cards by name, address, or specs
 */
function filterNearbyPoints(query) {
    const q = (query || "").toLowerCase().trim();
    const cards = document.querySelectorAll("#nearbyPointsGrid .nearby-card");
    cards.forEach(card => {
        const text = card.innerText.toLowerCase();
        if (!q || text.includes(q)) {
            card.style.display = "flex";
        } else {
            card.style.display = "none";
        }
    });
}

/**
 * Green Café Multi-Angle Real-Time Photo Switcher
 */
const greenCafeAngles = [
    {
        url: "https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=800&q=80",
        badge: "📍 Green Café • Table A2 Active Hub",
        speed: "⚡ 65W Fast PD Desk Dock • 100% Full"
    },
    {
        url: "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80",
        badge: "☕ Green Café • Co-Working Hall & Workstations",
        speed: "⚡ 8 High-Speed PD Ports Available"
    },
    {
        url: "https://images.unsplash.com/photo-1498804103079-a6351b050096?auto=format&fit=crop&w=800&q=80",
        badge: "⚡ Green Café • Portable Power Hub Pickup Bar",
        speed: "🔋 10,000 mAh Carryable Packs Docked"
    }
];

function switchGreenCafePhoto(idx, btn) {
    const img = document.getElementById("greenCafePhotoImg");
    const badge = document.getElementById("greenCafePhotoBadge");
    const buttons = document.querySelectorAll(".cafe-gallery-switchers .cafe-angle-btn");

    if (buttons) {
        buttons.forEach((b, i) => {
            if (i === idx) b.classList.add("active");
            else b.classList.remove("active");
        });
    }

    const target = greenCafeAngles[idx] || greenCafeAngles[0];
    if (img) {
        img.style.opacity = "0.3";
        setTimeout(() => {
            img.src = target.url;
            img.style.opacity = "1";
        }, 140);
    }
    if (badge) {
        badge.innerHTML = `${target.badge} <span class="photo-rating-badge" style="margin-left: 6px;"><span class="star-gold">★</span> 4.9</span>`;
    }
}

/**
 * Instant Real-Time Hub Reservation Action
 */
function reserveNearbyHub(btn, cafeName) {
    if (!btn || btn.classList.contains("reserved")) return;
    btn.classList.add("reserved");
    btn.innerHTML = `✓ Reserved (15m)`;
    btn.disabled = true;

    // Real-time toast feedback
    const notif = document.createElement("div");
    notif.className = "realtime-toast";
    notif.innerHTML = `<span>⚡ <strong>${escapeHTML(cafeName)}:</strong> 1x 65W Hub Port held for you (15 mins)</span>`;
    document.body.appendChild(notif);

    setTimeout(() => {
        notif.classList.add("show");
    }, 50);

    setTimeout(() => {
        notif.classList.remove("show");
        setTimeout(() => notif.remove(), 400);
    }, 3500);
}

/**
 * Real-Time Telemetry & Timestamp Streaming Engine
 * Continuously simulates live IoT telemetry packets from Green Café Table A2
 */
function initRealtimeTelemetryEngine() {
    // Format real-time dynamic timestamp on receipt
    function updateLiveReceiptTimestamp() {
        const timeEl = document.getElementById("receiptLiveTime");
        if (timeEl) {
            const now = new Date();
            const options = { hour: '2-digit', minute: '2-digit', hour12: true };
            const timeStr = now.toLocaleTimeString([], options);
            timeEl.innerText = `Verified transaction on Chargr Network • Completed Today at ${timeStr} • Live Verified`;
        }
    }
    updateLiveReceiptTimestamp();

    // Periodic live telemetry jitter to represent streaming IoT connection
    const voltEl = document.getElementById("liveTelemetryVoltage");
    const currEl = document.getElementById("liveTelemetryCurrent");
    const pingEl = document.getElementById("liveTelemetryPing");

    setInterval(() => {
        if (voltEl) {
            const v = (20.16 + (Math.random() * 0.10)).toFixed(2);
            voltEl.innerText = `${v} V`;
        }
        if (currEl) {
            const a = (3.22 + (Math.random() * 0.05)).toFixed(2);
            const w = (parseFloat(voltEl ? voltEl.innerText : 20.2) * parseFloat(a)).toFixed(1);
            currEl.innerText = `${a} A (${w}W)`;
        }
        if (pingEl) {
            const p = Math.floor(11 + Math.random() * 5);
            pingEl.innerText = `${p} ms`;
        }
    }, 2400);
}

/**
 * Open the Review Popup Modal (Direct Dialog)
 */
function openReviewModal() {
    const backdrop = document.getElementById("reviewModalBackdrop");
    const modalDialog = document.getElementById("reviewModalDialog");

    if (!backdrop) return;
    backdrop.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    if (modalDialog) {
        modalDialog.style.display = "block";
        modalDialog.classList.add("glide-in");
    }
}

/**
 * Close the Review Popup Modal
 */
function closeReviewModal() {
    const backdrop = document.getElementById("reviewModalBackdrop");
    const modalDialog = document.getElementById("reviewModalDialog");

    if (backdrop) {
        backdrop.classList.add("hidden");
        document.body.style.overflow = "";
    }
    if (modalDialog) {
        modalDialog.classList.remove("glide-in");
    }
}

/**
 * Close modal if user clicks outside the modal dialog
 */
function handleBackdropClick(event) {
    if (event.target.id === "reviewModalBackdrop") {
        closeReviewModal();
    }
}

/**
 * Set the star rating permanently on click with charging color progression
 * @param {number} number - Rating from 1 to 5
 */
function rate(number) {
    currentRating = number;
    const starContainer = document.getElementById("starContainer");
    const stars = document.querySelectorAll(".stars .star-btn");

    if (starContainer) {
        starContainer.className = "stars rating-" + number;
    }

    stars.forEach(function(star, index) {
        if (index < number) {
            star.classList.add("selected");
            star.classList.remove("hovered");
        } else {
            star.classList.remove("selected");
            star.classList.remove("hovered");
        }
    });

    // Update mini battery charge pill
    updateChargePill(number);

    // Send visible pulse of current along connecting wire to charge neon battery
    triggerElectricWireSurge(number);

    const ratingText = document.getElementById("ratingText");
    if (ratingText) {
        ratingText.innerText = ratingDescriptions[number] || `${number} out of 5 stars`;
        ratingText.classList.add("active");
        if (chargePillData[number]) {
            ratingText.style.color = chargePillData[number].color;
        }
    }

    // Hide any previous validation error
    const errorMsg = document.getElementById("ratingError");
    if (errorMsg) {
        errorMsg.style.display = "none";
    }
}

/**
 * Preview stars and battery fill on mouse hover
 * @param {number} number - Hovered star number
 */
function hoverStar(number) {
    const starContainer = document.getElementById("starContainer");
    const stars = document.querySelectorAll(".stars .star-btn");

    if (starContainer) {
        for (let i = 1; i <= 5; i++) {
            starContainer.classList.remove("hover-" + i);
        }
        starContainer.classList.add("hover-" + number);
    }

    stars.forEach(function(star, index) {
        if (index < number) {
            star.classList.add("hovered");
        } else {
            star.classList.remove("hovered");
        }
    });

    if (currentRating === 0) {
        updateChargePill(number);
        triggerElectricWireSurge(number);
    }
}

/**
 * Reset star hover preview back to current selected rating
 */
function resetStarHover() {
    const starContainer = document.getElementById("starContainer");
    const stars = document.querySelectorAll(".stars .star-btn");

    if (starContainer) {
        for (let i = 1; i <= 5; i++) {
            starContainer.classList.remove("hover-" + i);
        }
        if (currentRating > 0) {
            starContainer.className = "stars rating-" + currentRating;
        } else {
            starContainer.className = "stars";
        }
    }

    stars.forEach(function(star, index) {
        star.classList.remove("hovered");
        if (index < currentRating) {
            star.classList.add("selected");
        } else {
            star.classList.remove("selected");
        }
    });

    updateChargePill(currentRating);
    triggerElectricWireSurge(currentRating);
}

/**
 * Sends a visible high-voltage current pulse along the connecting wire
 * and charges the neon battery icon
 */
function triggerElectricWireSurge(number) {
    const surge = document.getElementById("wireCurrentSurge");
    const neonUnit = document.getElementById("neonBatteryUnit");
    const neonFill = document.getElementById("neonBatteryFill");
    const voltageBadge = document.getElementById("neonVoltageBadge");

    if (surge) {
        surge.classList.remove("pulse");
        void surge.offsetWidth; // Force reflow
        surge.classList.add("pulse");
    }

    const voltageMap = {
        0: { volt: "0V STANDBY", pct: "0%", color: "#00ff66" },
        1: { volt: "5V / 10W", pct: "20%", color: "#8b151b" },
        2: { volt: "9V / 18W", pct: "40%", color: "#ef4444" },
        3: { volt: "15V / 45W", pct: "60%", color: "#f97316" },
        4: { volt: "20V / 65W", pct: "80%", color: "#eab308" },
        5: { volt: "28V / 100W PD", pct: "100%", color: "#00ff66" }
    };

    const target = voltageMap[number] || voltageMap[0];

    // Synchronize battery charge arrival with wire pulse (~200ms)
    setTimeout(function() {
        if (neonFill) {
            neonFill.style.width = target.pct;
            neonFill.style.backgroundColor = target.color;
            neonFill.style.boxShadow = `0 0 14px ${target.color}`;
        }
        if (voltageBadge) {
            voltageBadge.innerText = target.volt;
            voltageBadge.style.color = target.color === "#8b151b" ? "#ff6b6b" : (number === 5 ? "#00ff66" : target.color);
        }
        if (neonUnit && number > 0) {
            neonUnit.classList.remove("charge-surge");
            void neonUnit.offsetWidth;
            neonUnit.classList.add("charge-surge");
        }
    }, 200);
}

/**
 * Update the accompanying battery status pill
 */
function updateChargePill(number) {
    const pill = document.getElementById("chargeStatusPill");
    const pillText = document.getElementById("chargeStatusPillText");
    const batteryLevel = document.getElementById("miniBatteryLevel");

    if (!pill || !pillText || !batteryLevel) return;

    if (number > 0 && chargePillData[number]) {
        const data = chargePillData[number];
        pill.classList.add("active");
        batteryLevel.style.setProperty("--pill-fill", data.percent);
        batteryLevel.style.setProperty("--pill-color", data.color);
        pill.style.setProperty("--pill-color", data.color);
        pill.style.setProperty("--pill-bg", data.bg);
        pill.style.setProperty("--pill-border", data.border);
        pillText.innerText = data.text;
    } else {
        pill.classList.remove("active");
        batteryLevel.style.setProperty("--pill-fill", "0%");
        batteryLevel.style.removeProperty("--pill-color");
        pill.style.removeProperty("--pill-color");
        pill.style.removeProperty("--pill-bg");
        pill.style.removeProperty("--pill-border");
        pillText.innerText = "No Rating";
    }
}

/**
 * Toggle feedback tag selection
 */
function selectTag(button) {
    button.classList.toggle("selected");
}

/**
 * Update character counter for optional feedback textarea
 */
function updateCharCounter(textarea) {
    const counter = document.getElementById("charCounter");
    if (counter) {
        counter.textContent = `${textarea.value.length} / 500`;
    }
}

/**
 * Submit the customer review via Popup Modal, save to SQLite (or localStorage),
 * and update vendor dashboard in real time.
 */
async function submitReview() {
    const errorMsg = document.getElementById("ratingError");

    // Validation: star rating must be selected
    if (currentRating === 0) {
        if (errorMsg) {
            errorMsg.style.display = "block";
            errorMsg.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
    }

    if (errorMsg) {
        errorMsg.style.display = "none";
    }

    const submitBtn = document.getElementById("submitBtn");
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Saving...</span>`;
    }

    // Gather user input data
    const feedbackText = document.getElementById("feedback") ? document.getElementById("feedback").value.trim() : "";
    const selectedTagButtons = document.querySelectorAll("#feedbackTags .tag-btn.selected");
    const selectedTags = [];
    selectedTagButtons.forEach(function(btn) {
        const tag = btn.getAttribute("data-tag") || btn.innerText.replace("✓", "").trim();
        selectedTags.push(tag);
    });

    // Populate Success Message Card inside popup
    const successStars = document.getElementById("successStars");
    const successScoreText = document.getElementById("successScoreText");
    if (successStars) {
        let starStr = "";
        for (let i = 0; i < 5; i++) {
            starStr += i < currentRating ? "★" : "☆";
        }
        successStars.innerText = starStr;
        if (chargePillData[currentRating]) {
            successStars.style.color = chargePillData[currentRating].color;
        }
    }
    if (successScoreText) {
        const percent = currentRating * 20;
        successScoreText.innerText = `${percent}% Full Charge (${currentRating}.0 / 5.0)`;
    }

    // Populate tags in success card
    const successTagsLine = document.getElementById("successTagsLine");
    const successTagsList = document.getElementById("successTagsList");
    if (successTagsLine && successTagsList) {
        if (selectedTags.length > 0) {
            successTagsList.innerHTML = selectedTags
                .map(tag => `<span class="summary-tag-pill">${escapeHTML(tag)}</span>`)
                .join("");
            successTagsLine.style.display = "flex";
        } else {
            successTagsLine.style.display = "none";
        }
    }

    // Populate comments in success card
    const successCommentLine = document.getElementById("successCommentLine");
    const successCommentText = document.getElementById("successCommentText");
    if (successCommentLine && successCommentText) {
        if (feedbackText.length > 0) {
            successCommentText.innerText = `"${feedbackText}"`;
            successCommentLine.style.display = "flex";
        } else {
            successCommentLine.style.display = "none";
        }
    }

    // Switch view inside modal: Hide form, show success container
    const formContainer = document.getElementById("reviewFormContainer");
    const successContainer = document.getElementById("reviewSuccessContainer");
    if (formContainer && successContainer) {
        formContainer.style.display = "none";
        successContainer.style.display = "block";
    }

    // Populate the Post-Submit Session Summary Card on the main page
    const postSubmitCard = document.getElementById("submittedReviewSummaryCard");
    const postSubmitStars = document.getElementById("postSubmitStars");
    const postSubmitScore = document.getElementById("postSubmitScore");
    const postSubmitTags = document.getElementById("postSubmitTagsContainer");
    const postSubmitComment = document.getElementById("postSubmitCommentText");

    if (postSubmitCard) {
        let starsStr = "";
        for (let i = 0; i < 5; i++) {
            starsStr += i < currentRating ? "★" : "☆";
        }
        if (postSubmitStars) {
            postSubmitStars.innerText = starsStr;
            if (chargePillData[currentRating]) {
                postSubmitStars.style.color = chargePillData[currentRating].color;
            }
        }
        if (postSubmitScore) {
            const desc = ratingDescriptions[currentRating] || `${currentRating} Stars`;
            postSubmitScore.innerText = `${currentRating}.0 / 5.0 — ${desc.split("—")[1] || "Rated"}`;
        }
        if (postSubmitTags) {
            if (selectedTags.length > 0) {
                postSubmitTags.innerHTML = selectedTags
                    .map(t => `<span class="submitted-tag-pill">${escapeHTML(t)}</span>`)
                    .join("");
                postSubmitTags.style.display = "flex";
            } else {
                postSubmitTags.style.display = "none";
            }
        }
        if (postSubmitComment) {
            if (feedbackText.trim().length > 0) {
                postSubmitComment.innerText = `"${feedbackText.trim()}"`;
                postSubmitComment.style.display = "block";
            } else {
                postSubmitComment.style.display = "none";
            }
        }
        postSubmitCard.style.display = "block";
    }

    // Prepare Review Object
    const newReview = {
        id: "rev-" + Date.now(),
        author: "Verified Customer (You)",
        avatar: "Ch",
        dateText: "✓ Verified charging session • Just now",
        rating: currentRating,
        comment: feedbackText || "Verified session completed successfully. Customer left a positive rating.",
        tags: selectedTags,
        session: "CHG-9821",
        station: "Station A2",
        timeAgo: "Just now",
        isUserSubmitted: true,
        acknowledged: false
    };

    // If SQLite Backend is connected, persist via REST API
    if (isBackendConnected) {
        try {
            const response = await fetch("/api/reviews", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    rating: currentRating,
                    comment: newReview.comment,
                    tags: selectedTags,
                    session: newReview.session,
                    station: newReview.station,
                    author: newReview.author
                })
            });

            if (response.ok) {
                const resData = await response.json();
                if (resData.reviewId) {
                    newReview.id = resData.reviewId;
                }
                if (resData.metrics) {
                    appData.ratingsCount = resData.metrics.counts;
                    appData.tagsCount = resData.metrics.tagsCount;
                }
            }
        } catch (e) {
            console.warn("Backend submit error, fallback to local storage:", e);
        }
    } else {
        // Fallback local counts increment
        appData.ratingsCount[currentRating] = (appData.ratingsCount[currentRating] || 0) + 1;
        selectedTags.forEach(function(tag) {
            appData.tagsCount[tag] = (appData.tagsCount[tag] || 0) + 1;
        });
    }

    appData.reviews.unshift(newReview);
    saveAppData();
    renderAllViews();

    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = `<span>Submit Review</span><span class="btn-arrow">→</span>`;
    }

    // Smooth transition from popup to the Post-Charging Summary & Hub Page
    setTimeout(function() {
        closeReviewModal();
        const postCard = document.getElementById("submittedReviewSummaryCard");
        if (postCard) {
            postCard.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }, 1100);
}

/**
 * Handle "Charge Again" action: resets the session state and initiates fresh charging sequence & popup
 */
function chargeAgainAction() {
    resetReviewForm();
    const overlay = document.getElementById("chargingSequenceOverlay");
    if (overlay) overlay.classList.remove("hidden");
    openReviewModal(false);
}

/**
 * Real-time filter for Nearby Chargr Points
 */
function filterNearbyPoints(query) {
    const q = (query || "").toLowerCase().trim();
    const cards = document.querySelectorAll("#nearbyPointsGrid .nearby-card");
    cards.forEach(function(card) {
        const text = card.innerText.toLowerCase();
        card.style.display = text.includes(q) ? "flex" : "none";
    });
}

/**
 * Interactive directions alert for nearby points
 */
function openDirections(cafeName) {
    alert(`📍 Navigating to ${cafeName}!\n\n• Charging Hubs: Active & Available\n• Distance: Within quick walking distance\n• Fast USB-C PD & Carryable power ready for your mobile or laptop.`);
}

/**
 * Reset review form to allow submitting another review
 */
function resetReviewForm() {
    currentRating = 0;

    const starContainer = document.getElementById("starContainer");
    if (starContainer) {
        starContainer.className = "stars";
    }

    const starBtns = document.querySelectorAll(".stars .star-btn");
    starBtns.forEach(function(btn) {
        btn.classList.remove("selected", "hovered");
    });

    updateChargePill(0);

    const ratingText = document.getElementById("ratingText");
    if (ratingText) {
        ratingText.innerText = "No rating selected";
        ratingText.classList.remove("active");
        ratingText.style.color = "";
    }

    const errorMsg = document.getElementById("ratingError");
    if (errorMsg) {
        errorMsg.style.display = "none";
    }

    const tagButtons = document.querySelectorAll("#feedbackTags .tag-btn");
    tagButtons.forEach(function(btn) {
        btn.classList.remove("selected");
    });

    const textarea = document.getElementById("feedback");
    if (textarea) {
        textarea.value = "";
    }
    const counter = document.getElementById("charCounter");
    if (counter) {
        counter.textContent = "0 / 500";
    }

    const formContainer = document.getElementById("reviewFormContainer");
    const successContainer = document.getElementById("reviewSuccessContainer");
    if (formContainer && successContainer) {
        successContainer.style.display = "none";
        formContainer.style.display = "block";
    }
}


/* ==========================================================================
   WORK 2: VENDOR PORTAL & DASHBOARD CONTROLLER
   ========================================================================== */

/**
 * Check if vendor has an active session on page load
 */
function checkVendorAuthSession() {
    const isLoggedIn = sessionStorage.getItem(AUTH_KEY) === "true";
    const loginView = document.getElementById("vendorLoginView");
    const dashView = document.getElementById("vendorDashboardView");
    const navProfile = document.getElementById("vendorNavProfile");

    if (isLoggedIn) {
        if (loginView) loginView.style.display = "none";
        if (dashView) dashView.classList.add("active");
        if (navProfile) navProfile.style.display = "flex";
        renderAllViews();
    } else {
        if (loginView) loginView.style.display = "block";
        if (dashView) dashView.classList.remove("active");
        if (navProfile) navProfile.style.display = "none";
    }
}

/**
 * Handle Vendor Login Form Submission with SQLite authentication
 */
async function handleVendorLogin(event) {
    if (event) event.preventDefault();

    const emailInput = document.getElementById("vendorEmail");
    const passInput = document.getElementById("vendorPassword");
    const email = emailInput ? emailInput.value.trim() : "";
    const pass = passInput ? passInput.value.trim() : "";
    const errorEl = document.getElementById("vendorLoginError");
    const loginBtn = document.getElementById("loginBtn");

    if (!email || !pass) {
        if (errorEl) {
            errorEl.innerText = "Please enter both email and password.";
            errorEl.style.display = "block";
        }
        return;
    }

    if (loginBtn) {
        loginBtn.innerHTML = `<span>Signing in...</span>`;
    }

    // Try SQLite Backend Authentication
    if (isBackendConnected) {
        try {
            const response = await fetch("/api/vendor/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password: pass })
            });

            if (response.ok) {
                const data = await response.json();
                if (data.authenticated) {
                    sessionStorage.setItem(AUTH_KEY, "true");
                    if (data.vendor && data.vendor.name) {
                        const profEl = document.getElementById("vendorProfileName");
                        if (profEl) profEl.innerText = `${data.vendor.name} Admin`;
                    }
                    completeVendorLogin();
                    return;
                }
            }
        } catch (e) {
            console.warn("Backend login failed, fallback to local check:", e);
        }
    }

    // Standalone fallback: Accepts non-empty demo credentials
    if (email.length > 0 && pass.length > 0) {
        sessionStorage.setItem(AUTH_KEY, "true");
        completeVendorLogin();
    } else {
        if (errorEl) {
            errorEl.innerText = "Invalid vendor credentials. Use vendor@greencafe.com / password123 or Demo Sign In.";
            errorEl.style.display = "block";
        }
        if (loginBtn) {
            loginBtn.innerHTML = `<span>Sign In to Vendor Dashboard</span>`;
        }
    }
}

function completeVendorLogin() {
    const errorEl = document.getElementById("vendorLoginError");
    if (errorEl) errorEl.style.display = "none";

    const loginView = document.getElementById("vendorLoginView");
    const dashView = document.getElementById("vendorDashboardView");
    const navProfile = document.getElementById("vendorNavProfile");

    if (loginView) loginView.style.display = "none";
    if (dashView) dashView.classList.add("active");
    if (navProfile) navProfile.style.display = "flex";

    const loginBtn = document.getElementById("loginBtn");
    if (loginBtn) {
        loginBtn.innerHTML = `<span>Sign In to Vendor Dashboard</span>`;
    }

    renderAllViews();
}

/**
 * One-click demo login for professors/evaluators
 */
function quickDemoLogin() {
    const emailInput = document.getElementById("vendorEmail");
    const passInput = document.getElementById("vendorPassword");
    if (emailInput) emailInput.value = "vendor@greencafe.com";
    if (passInput) passInput.value = "password123";
    handleVendorLogin();
}

/**
 * Sign out from Vendor Portal
 */
function vendorSignOut() {
    sessionStorage.removeItem(AUTH_KEY);
    checkVendorAuthSession();
}

/**
 * Filter reviews displayed on the Vendor Dashboard
 */
function filterVendorReviews(type, button) {
    activeVendorFilter = type;

    // Update active button state
    const buttons = document.querySelectorAll("#reviewFilterGroup .filter-pill");
    buttons.forEach(btn => btn.classList.remove("active"));
    if (button) button.classList.add("active");

    renderVendorReviewsList();
}

/**
 * Toggle review acknowledgment state
 */
async function toggleAcknowledge(reviewId, button) {
    const review = appData.reviews.find(r => r.id === reviewId);
    if (!review) return;

    review.acknowledged = !review.acknowledged;
    saveAppData();
    renderVendorReviewsList();

    if (isBackendConnected && review.acknowledged) {
        try {
            await fetch("/api/reviews/acknowledge", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reviewId })
            });
        } catch (e) {
            console.warn("Could not sync acknowledgment to SQLite:", e);
        }
    }
}

/**
 * Prompt vendor to reply to a review and persist to SQLite
 */
async function replyToReview(reviewId) {
    const review = appData.reviews.find(r => r.id === reviewId);
    if (!review) return;

    const currentReply = review.vendorReply || "";
    const promptMsg = `Reply to ${review.author}'s review (${review.rating}★):\n\n"Thank you for charging with Green Café! ..."`;
    const reply = prompt(promptMsg, currentReply);

    if (reply !== null && reply.trim().length > 0) {
        review.vendorReply = reply.trim();
        review.acknowledged = true;
        saveAppData();
        renderVendorReviewsList();

        if (isBackendConnected) {
            try {
                await fetch("/api/reviews/reply", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        reviewId,
                        reply: review.vendorReply
                    })
                });
            } catch (e) {
                console.warn("Could not sync reply to SQLite:", e);
            }
        }

        alert("Your response has been saved and posted to the customer!");
    }
}


/* ==========================================================================
   VIEW RENDERING & DYNAMIC METRICS
   ========================================================================== */

/**
 * Render the EV battery charge meter blocks (5-segment battery gauge)
 * Dark Red -> Red -> Orange -> Yellow -> Green
 */
function renderBatteryMeterBlocks(containerId, score) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const blockClasses = [
        "block-dark-red",
        "block-red",
        "block-orange",
        "block-yellow",
        "block-green"
    ];

    let html = "";
    for (let i = 1; i <= 5; i++) {
        const blockClass = blockClasses[i - 1];
        if (score >= i) {
            html += `<div class="meter-block ${blockClass} active" title="${i}★ Level Active"></div>`;
        } else if (score > i - 1) {
            const fillPct = Math.round((score - (i - 1)) * 100);
            html += `<div class="meter-block ${blockClass} partial" style="--block-fill: ${fillPct}%;" title="${i}★ Level (${fillPct}%)">
                <div class="meter-block-fill"></div>
            </div>`;
        } else {
            html += `<div class="meter-block ${blockClass}" title="${i}★ Level Empty"></div>`;
        }
    }

    container.innerHTML = html;
}

/**
 * Render all views, statistical data, and review feeds
 */
function renderAllViews() {
    const metrics = computeMetrics();
    const { total, averageFormatted, batteryPercent, satisfactionRate, counts } = metrics;

    // --- Vendor Portal (Work 2) Overall Rating & 5-Segment Battery Gauge ---
    const dashOverall = document.getElementById("dashOverallRating");
    if (dashOverall) dashOverall.innerText = `${averageFormatted} ⭐`;

    renderBatteryMeterBlocks("dashBatteryBlocks", metrics.average);

    const dashBatteryText = document.getElementById("dashBatteryText");
    if (dashBatteryText) {
        dashBatteryText.innerHTML = `<strong>${batteryPercent}%</strong> Full Charge (${averageFormatted} / 5)`;
    }

    const dashTotal = document.getElementById("dashTotalReviews");
    if (dashTotal) dashTotal.innerText = total;

    const dashVerified = document.getElementById("dashVerifiedReviews");
    if (dashVerified) dashVerified.innerText = total;

    const dashSatisfaction = document.getElementById("dashSatisfactionRate");
    if (dashSatisfaction) dashSatisfaction.innerText = `${satisfactionRate}%`;

    const filterCountAll = document.getElementById("filterCountAll");
    if (filterCountAll) filterCountAll.innerText = total;

    // Vendor Dashboard Rating Distribution Breakdown
    const dashDistribution = [
        { key: 5, barId: "dashBarFive", pctId: "dashPctFive", countId: "dashCountFive" },
        { key: 4, barId: "dashBarFour", pctId: "dashPctFour", countId: "dashCountFour" },
        { key: 3, barId: "dashBarThree", pctId: "dashPctThree", countId: "dashCountThree" },
        { key: 2, barId: "dashBarTwo", pctId: "dashPctTwo", countId: "dashCountTwo" },
        { key: 1, barId: "dashBarOne", pctId: "dashPctOne", countId: "dashCountOne" }
    ];

    dashDistribution.forEach(function(item) {
        const count = counts[item.key] || 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        const bar = document.getElementById(item.barId);
        const pctEl = document.getElementById(item.pctId);
        const countEl = document.getElementById(item.countId);
        if (bar) bar.style.width = pct + "%";
        if (pctEl) pctEl.innerText = pct + "%";
        if (countEl) countEl.innerText = count;
    });

    renderServiceMetrics(total);
    renderVendorReviewsList();
}

/**
 * Render Vendor Reviews feed on Vendor Dashboard with filters
 */
function renderVendorReviewsList() {
    const list = document.getElementById("vendorReviewsList");
    if (!list) return;

    let reviews = appData.reviews || [];

    // Apply Filter
    if (activeVendorFilter === "5") {
        reviews = reviews.filter(r => r.rating === 5);
    } else if (activeVendorFilter === "4") {
        reviews = reviews.filter(r => r.rating === 4);
    } else if (activeVendorFilter === "critical") {
        reviews = reviews.filter(r => r.rating <= 3);
    }

    if (reviews.length === 0) {
        list.innerHTML = `<div style="padding: 24px; text-align: center; color: var(--text-muted);">No reviews matching this filter.</div>`;
        return;
    }

    list.innerHTML = reviews.map(function(review) {
        let starStr = "";
        for (let i = 0; i < 5; i++) {
            starStr += i < review.rating ? "★" : "☆";
        }

        const tagsHtml = review.tags && review.tags.length > 0
            ? `<div class="review-tags-display">
                ${review.tags.map(t => `<span class="review-tag-chip">${escapeHTML(t)}</span>`).join("")}
              </div>`
            : "";

        const ackClass = review.acknowledged ? " acknowledged" : "";
        const ackText = review.acknowledged ? "✓ Acknowledged" : "Mark Acknowledged";

        let replyHtml = "";
        if (review.vendorReply) {
            replyHtml = `
                <div style="margin-top: 12px; background: rgba(0, 230, 118, 0.12); border-left: 3px solid var(--primary-green); padding: 10px 14px; border-radius: 4px; font-size: 13px; color: #ffffff;">
                    <strong style="color: var(--primary-green);">Green Café Response:</strong> "${escapeHTML(review.vendorReply)}"
                </div>
            `;
        }

        return `
            <div class="vendor-review-item interactive-card${review.isUserSubmitted ? ' highlight-new' : ''}">
                <div class="vendor-review-header">
                    <div class="driver-info">
                        <div class="driver-avatar">${escapeHTML(review.avatar || "GC")}</div>
                        <div>
                            <strong>${escapeHTML(review.author || "Customer")}</strong>
                            <div class="driver-meta">
                                <span class="session-chip">${escapeHTML(review.session || "CHG-9821")}</span> • 
                                <span>${escapeHTML(review.station || "Station A2")}</span> • 
                                <span>${escapeHTML(review.timeAgo || "Recently")}</span>
                            </div>
                        </div>
                    </div>
                    <span class="review-stars">${starStr}</span>
                </div>

                <p class="review-body">${escapeHTML(review.comment || "")}</p>
                ${tagsHtml}
                ${replyHtml}

                <div class="vendor-review-actions">
                    <button type="button" class="ack-btn${ackClass}" onclick="toggleAcknowledge('${review.id}', this)">
                        ${ackText}
                    </button>
                    <button type="button" class="reply-btn" onclick="replyToReview('${review.id}')">
                        💬 Respond / Reply
                    </button>
                </div>
            </div>
        `;
    }).join("");
}

/**
 * Render service strengths and issues metrics on Vendor Dashboard
 */
function renderServiceMetrics(total) {
    const tags = appData.tagsCount || {};

    const metricsMap = [
        { key: "Fast charging", countId: "metricFastCharging", barId: "metricBarFast" },
        { key: "Easy to use", countId: "metricEasyToUse", barId: "metricBarEasy" },
        { key: "Helpful vendor", countId: "metricHelpfulVendor", barId: "metricBarHelpful" },
        { key: "Clean location", countId: "metricCleanLocation", barId: "metricBarClean" },
        { key: "Charger issue", countId: "metricChargerIssue", barId: "metricBarIssue" }
    ];

    metricsMap.forEach(function(item) {
        const count = tags[item.key] || 0;
        const pct = total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0;
        const countEl = document.getElementById(item.countId);
        const barEl = document.getElementById(item.barId);

        if (countEl) countEl.innerText = `${count} sessions`;
        if (barEl) barEl.style.width = `${pct}%`;
    });
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHTML(str) {
    if (!str) return "";
    return String(str).replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

/* ==========================================================================
   ELECTRIC CURRENT & COLOR-SURGE PROXIMITY ENGINE
   Standard clean layout (no frame bending or sliding) with smooth electric
   current activation and color transitions when the cursor approaches.
   ========================================================================== */

function initElectricCurrentEngine() {
    let mouseX = -1000;
    let mouseY = -1000;
    let isTicking = false;

    window.addEventListener("mousemove", function(e) {
        mouseX = e.clientX;
        mouseY = e.clientY;
        if (!isTicking) {
            isTicking = true;
            requestAnimationFrame(updateElectricCurrent);
        }
    }, { passive: true });

    function updateElectricCurrent() {
        const currentElements = document.querySelectorAll(
            ".interactive-card, .charging-hero-card, .session-receipt-card, .vendor-kpi-card, .vendor-analytics-card, .vendor-reviews-card, .vendor-review-item, .vendor-login-card, .modal-dialog"
        );

        currentElements.forEach(function(el) {
            const rect = el.getBoundingClientRect();
            // Check if element is in viewport
            if (rect.bottom < -40 || rect.top > window.innerHeight + 40) return;

            // Distance from cursor to element boundary
            const dx = Math.max(rect.left - mouseX, 0, mouseX - rect.right);
            const dy = Math.max(rect.top - mouseY, 0, mouseY - rect.bottom);
            const dist = Math.hypot(dx, dy);

            // Activate electric current surge if cursor is near or inside (within 60px)
            if (dist < 60) {
                el.classList.add("active-current");
            } else {
                el.classList.remove("active-current");
            }
        });

        isTicking = false;
    }
}

/* ==========================================================================
   HIGH-VOLTAGE CYBER-ELECTRIC CANVAS ATMOSPHERE
   - Pulsing power grid gridlines with neon cyan / electric lime
   - Downward-flowing PCB circuit current traces with traveling glowing packets
   - Subtle glowing lightning arcs discharging between nodes
   - Radial spark particle discharge engine radiating from cursor clicks
   ========================================================================== */

function initElectricCanvasAtmosphere() {
    const canvas = document.getElementById("electricAtmosphereCanvas");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    // Canvas atmosphere neutralized for clean understated matte obsidian theme
    // (No shaking lines, no jitter, no rainbow/DJ effects)
    if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
}

/**
 * Global Spring Physics Click Handler: triggers an inward glow & soft scale jump (scale(1.03))
 * on interactive buttons and action elements
 */
function initSpringClickInteractions() {
    document.addEventListener("click", function(e) {
        const target = e.target.closest(
            ".og-tab, .og-btn-primary, .hud-charge-again-btn, .quick-filter-pill, .nearby-reserve-btn, .nearby-action-btn, .service-action-pill, .og-top-cta, .og-copy-txn-btn, .clean-star-btn"
        );
        if (target && !target.classList.contains("btn-clicked-pop")) {
            triggerSpringClickEffect(target);
        }
    });
}

// Initial bootstrap on DOM load
document.addEventListener("DOMContentLoaded", function() {
    renderAllViews();
    checkBackendConnection();
    initElectricCurrentEngine();
    initRealtimeTelemetryEngine();
    initSpringClickInteractions();
    // Play the smooth 3.5-second opening sequence
    initOpeningSequence();
});
