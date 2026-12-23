from __future__ import annotations

from app.semantic.base import EventSpectralEvidence, SemanticInferenceOutcome

MIN_VALID_PIXEL_COVERAGE = 0.20
MIN_EVIDENCE_STRENGTH = 0.30
TIE_MARGIN = 0.10
CLEAR_VEGETATION_SCORE = 0.40

# A surface only counts as vegetation or water if the index is in that range on one of the dates.
VEGETATED_NDVI = 0.20
WATER_NDWI = 0.0

# USGS places the lower bound of moderate burn severity near a 0.27 drop in NBR.
BURN_NBR_DROP = 0.27
BURNED_NBR_MAXIMUM = -0.05

# Clearing land lowers greenness and raises the built-up and bare-soil signals together. Those
# signals describe one transition, so a tie between them is not a mixed change.
SURFACE_EXPOSED = frozenset({"vegetation_decrease", "built_area_increase", "bare_ground_increase"})
SURFACE_COVERED = frozenset({"vegetation_increase", "built_area_decrease", "bare_ground_decrease"})


def _scaled_magnitude(value: float | None, scale: float) -> float:
    if value is None:
        return 0.0
    return max(0.0, min(abs(float(value)) / scale, 1.0))


def _compute_signal_scores(
    *,
    ndvi_delta: float | None,
    ndwi_delta: float | None,
    built_up_delta: float | None,
    nbr_delta: float | None,
) -> dict[str, float]:
    scores = {
        "vegetation_decrease": 0.0,
        "vegetation_increase": 0.0,
        "built_area_increase": 0.0,
        "built_area_decrease": 0.0,
        "water_expansion": 0.0,
        "water_contraction": 0.0,
        "bare_ground_increase": 0.0,
        "bare_ground_decrease": 0.0,
    }

    if ndvi_delta is not None:
        if ndvi_delta < 0:
            scores["vegetation_decrease"] += _scaled_magnitude(ndvi_delta, 0.35)
        if ndvi_delta > 0:
            scores["vegetation_increase"] += _scaled_magnitude(ndvi_delta, 0.35)

    if ndwi_delta is not None:
        if ndwi_delta > 0:
            scores["water_expansion"] += _scaled_magnitude(ndwi_delta, 0.30)
        if ndwi_delta < 0:
            scores["water_contraction"] += _scaled_magnitude(ndwi_delta, 0.30)

    if built_up_delta is not None:
        if built_up_delta > 0:
            scores["built_area_increase"] += _scaled_magnitude(built_up_delta, 0.30)
        if built_up_delta < 0:
            scores["built_area_decrease"] += _scaled_magnitude(built_up_delta, 0.30)

    if nbr_delta is not None:
        if nbr_delta < 0:
            scores["bare_ground_increase"] += _scaled_magnitude(nbr_delta, 0.30)
        if nbr_delta > 0:
            scores["bare_ground_decrease"] += _scaled_magnitude(nbr_delta, 0.30)

    if ndvi_delta is not None and ndvi_delta < -0.10 and (built_up_delta is None or built_up_delta < 0.05):
        scores["bare_ground_increase"] += 0.20

    if ndvi_delta is not None and ndvi_delta > 0.10 and (built_up_delta is None or built_up_delta < 0.05):
        scores["bare_ground_decrease"] += 0.15

    if built_up_delta is not None and built_up_delta > 0 and ndvi_delta is not None and ndvi_delta < 0:
        scores["built_area_increase"] += 0.20

    if built_up_delta is not None and built_up_delta < 0 and ndvi_delta is not None and ndvi_delta > 0:
        scores["built_area_decrease"] += 0.20

    return {label: min(1.0, max(0.0, score)) for label, score in scores.items()}


def _apply_surface_gates(scores: dict[str, float], spectral: EventSpectralEvidence) -> dict[str, float]:
    """Drop signals that contradict what the surface looked like on both dates."""
    gated = dict(scores)
    before_ndwi, after_ndwi = spectral.before_ndwi_mean, spectral.after_ndwi_mean
    if after_ndwi is not None and after_ndwi <= WATER_NDWI:
        gated["water_expansion"] = 0.0
    if before_ndwi is not None and before_ndwi <= WATER_NDWI:
        gated["water_contraction"] = 0.0
    if spectral.before_ndvi_mean is not None and spectral.before_ndvi_mean < VEGETATED_NDVI:
        gated["vegetation_decrease"] = 0.0
    if spectral.after_ndvi_mean is not None and spectral.after_ndvi_mean < VEGETATED_NDVI:
        gated["vegetation_increase"] = 0.0
    return gated


def _water_transition(spectral: EventSpectralEvidence) -> str | None:
    before_ndwi, after_ndwi = spectral.before_ndwi_mean, spectral.after_ndwi_mean
    if before_ndwi is None or after_ndwi is None:
        return None
    if before_ndwi <= WATER_NDWI < after_ndwi:
        return "water_expansion"
    if after_ndwi <= WATER_NDWI < before_ndwi:
        return "water_contraction"
    return None


def describe_surface_pattern(spectral: EventSpectralEvidence) -> str | None:
    """A more specific reading of a loss of cover, when the short-wave infrared bands allow one."""
    if spectral.nbr_delta is None or spectral.after_nbr_mean is None:
        return None
    if spectral.nbr_delta <= -BURN_NBR_DROP and spectral.after_nbr_mean <= BURNED_NBR_MAXIMUM:
        return "burn_signature"
    if (
        spectral.before_ndvi_mean is not None
        and spectral.after_ndvi_mean is not None
        and spectral.after_built_up_score is not None
        and spectral.before_ndvi_mean >= 0.30
        and spectral.after_ndvi_mean < 0.30
        and spectral.after_built_up_score > 0
    ):
        return "cleared_or_built"
    return None


def _resolve_label(scores: dict[str, float], transition: str | None) -> tuple[str, bool]:
    """The label, and whether it is a tie between signals that describe different changes."""
    if transition is not None and scores[transition] >= MIN_EVIDENCE_STRENGTH:
        return transition, False

    best_label = max(scores, key=lambda label: scores[label])
    best_score = scores[best_label]
    if best_score < MIN_EVIDENCE_STRENGTH:
        return best_label, False

    leaders = {
        label for label, score in scores.items() if score >= MIN_EVIDENCE_STRENGTH and best_score - score <= TIE_MARGIN
    }
    for story, vegetation_label in (
        (SURFACE_EXPOSED, "vegetation_decrease"),
        (SURFACE_COVERED, "vegetation_increase"),
    ):
        if leaders <= story:
            # Say what was certainly there: losing forest is a vegetation change first, and the
            # indices cannot tell new buildings from bare soil or pasture.
            return (vegetation_label if scores[vegetation_label] >= CLEAR_VEGETATION_SCORE else best_label), False
    if len(leaders) == 1:
        return best_label, False
    return "mixed_change", True


def _format_change(before_value: float | None, after_value: float | None, delta: float | None) -> str:
    if before_value is None or after_value is None or delta is None:
        return "not available"
    return f"{before_value:.3f} -> {after_value:.3f} (Δ {delta:+.3f})"


def infer_semantic_change(
    *,
    spectral: EventSpectralEvidence,
    embedding_distance: float | None,
    baseline_land_cover: str | None,
) -> SemanticInferenceOutcome:
    scores = _apply_surface_gates(
        _compute_signal_scores(
            ndvi_delta=spectral.ndvi_delta,
            ndwi_delta=spectral.ndwi_delta,
            built_up_delta=spectral.built_up_delta,
            nbr_delta=spectral.nbr_delta,
        ),
        spectral,
    )

    ranked = sorted(scores.items(), key=lambda item: item[1], reverse=True)
    resolved_label, is_mixed = _resolve_label(scores, _water_transition(spectral))
    best_score = scores.get(resolved_label, ranked[0][1])
    # The runner-up is the strongest signal that tells a different story from the chosen label.
    same_story = next((group for group in (SURFACE_EXPOSED, SURFACE_COVERED) if resolved_label in group), {resolved_label})
    second_score = ranked[1][1] if is_mixed else max(score for label, score in ranked if label not in same_story)
    surface_pattern = describe_surface_pattern(spectral)

    embedding_strength = 0.0 if embedding_distance is None else min(1.0, max(0.0, embedding_distance / 0.45))
    coverage_strength = min(1.0, max(0.0, spectral.valid_pixel_coverage / 0.85))
    agreement = 1.0 if best_score <= 0 else max(0.0, min(1.0, 1.0 - (second_score / (best_score + 1e-6))))

    abstention_reasons: list[str] = []
    abstained = False

    if spectral.valid_pixel_coverage < MIN_VALID_PIXEL_COVERAGE:
        abstained = True
        abstention_reasons.append("insufficient_valid_pixel_coverage")

    if best_score < MIN_EVIDENCE_STRENGTH:
        abstained = True
        abstention_reasons.append("weak_semantic_evidence")

    semantic_label = "uncertain" if abstained else resolved_label

    semantic_confidence = (
        (0.45 * max(best_score, second_score if semantic_label == "mixed_change" else best_score))
        + (0.20 * embedding_strength)
        + (0.20 * coverage_strength)
        + (0.15 * agreement)
    )
    semantic_confidence = max(0.0, min(1.0, float(semantic_confidence)))

    if semantic_label == "uncertain":
        semantic_confidence = min(semantic_confidence, 0.45)
    elif semantic_label == "mixed_change":
        semantic_confidence = min(max(semantic_confidence, 0.35), 0.75)

    explanation = [
        f"Valid comparison coverage inside event footprint: {spectral.valid_pixel_coverage * 100:.1f}% ({spectral.valid_pixel_count}/{spectral.total_event_pixel_count} pixels).",
        f"NDVI: {_format_change(spectral.before_ndvi_mean, spectral.after_ndvi_mean, spectral.ndvi_delta)}.",
        f"NDWI: {_format_change(spectral.before_ndwi_mean, spectral.after_ndwi_mean, spectral.ndwi_delta)}.",
        f"Built-up index (NDBI): {_format_change(spectral.before_built_up_score, spectral.after_built_up_score, spectral.built_up_delta)}.",
        f"Burn/soil index (NBR): {_format_change(spectral.before_nbr_mean, spectral.after_nbr_mean, spectral.nbr_delta)}.",
    ]

    if embedding_distance is None:
        explanation.append("Embedding representation distance was unavailable for this event patch.")
    else:
        explanation.append(f"Embedding cosine distance between before/after event patches: {embedding_distance:.3f}.")

    if baseline_land_cover is not None:
        explanation.append(
            f"Baseline WorldCover dominant class context: {baseline_land_cover} (contextual baseline, not a temporal per-scene label)."
        )
    else:
        explanation.append("Baseline WorldCover class context was unavailable at semantic computation time.")

    if abstained:
        explanation.append(
            "Semantic classifier abstained and returned uncertain because available evidence did not meet reliability thresholds."
        )

    explanation.append(
        "Semantic evidence confidence reflects agreement and signal strength of observable change evidence; it is not a calibrated probability."
    )

    if surface_pattern == "burn_signature":
        explanation.append(
            "The drop in NBR is in the range associated with burned ground. The index cannot confirm a fire on its own."
        )
    elif surface_pattern == "cleared_or_built":
        explanation.append(
            "Vegetated ground became bright, bare or built surface. The indices cannot separate bare soil from buildings."
        )

    diagnostics = {
        "surface_pattern": surface_pattern,
        "best_score": round(float(best_score), 6),
        "second_score": round(float(second_score), 6),
        "agreement": round(float(agreement), 6),
        "coverage_strength": round(float(coverage_strength), 6),
        "embedding_strength": round(float(embedding_strength), 6),
    }

    return SemanticInferenceOutcome(
        semantic_label=semantic_label,
        semantic_confidence=round(semantic_confidence, 6),
        abstained=abstained,
        explanation=explanation,
        signal_scores={label: round(float(value), 6) for label, value in scores.items()},
        abstention_reasons=abstention_reasons,
        diagnostics=diagnostics,
    )
