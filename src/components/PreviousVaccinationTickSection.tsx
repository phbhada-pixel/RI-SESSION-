import React, { useMemo } from 'react';
import { Check, ChevronRight, History, Lock, Save } from 'lucide-react';
import { VaccineSchedule } from '../types';

export type PreviousTdCode = 'TD_1' | 'TD_2' | 'TD_BOOSTER';

interface ChildSeriesGroup {
  id: string;
  label: string;
  schedules: VaccineSchedule[];
}

const SERIES_ORDER: Array<{ id: string; label: string; match: (s: VaccineSchedule) => boolean }> = [
  {
    id: 'BIRTH',
    label: 'जन्म डोस (Birth)',
    match: (s) =>
      ['sch_bcg', 'sch_opv0', 'sch_hepb0'].includes(s.id) ||
      ['BCG', 'OPV-0', 'Hep-B 0'].includes(s.doseName),
  },
  {
    id: 'OPV',
    label: 'OPV (पोलिओ)',
    match: (s) =>
      ['sch_opv1', 'sch_opv2', 'sch_opv3', 'sch_opv_b'].includes(s.id) ||
      (s.doseName.startsWith('OPV-') && s.doseName !== 'OPV-0'),
  },
  {
    id: 'PENTA_DPT',
    label: 'Pentavalent / DPT',
    match: (s) =>
      ['sch_penta1', 'sch_penta2', 'sch_penta3', 'sch_dpt_b1', 'sch_dpt_b2'].includes(s.id) ||
      s.doseName.startsWith('Penta-') ||
      s.doseName.startsWith('DPT-'),
  },
  {
    id: 'ROTA',
    label: 'Rotavirus (रोटाव्हायरस)',
    match: (s) =>
      ['sch_rota1', 'sch_rota2', 'sch_rota3'].includes(s.id) || s.doseName.startsWith('Rota-'),
  },
  {
    id: 'FIPV',
    label: 'fIPV (पोलिओ इंजेक्शन)',
    match: (s) =>
      ['sch_fipv1', 'sch_fipv2', 'sch_fipv3'].includes(s.id) || s.doseName.startsWith('fIPV-'),
  },
  {
    id: 'PCV',
    label: 'PCV (न्यूमोकॉकल)',
    match: (s) =>
      ['sch_pcv1', 'sch_pcv2', 'sch_pcv_b'].includes(s.id) || s.doseName.startsWith('PCV-'),
  },
  {
    id: 'MR',
    label: 'MR (गोवर-रुबेला)',
    match: (s) => ['sch_mr1', 'sch_mr2'].includes(s.id) || s.doseName.startsWith('MR-'),
  },
  {
    id: 'TD_ADOLESCENT',
    label: 'किशोरवयीन Td (१० व १६ वर्षे)',
    match: (s) => ['sch_td10', 'sch_td16'].includes(s.id) || s.doseName.startsWith('Td-'),
  },
];

function groupChildSchedules(schedules: VaccineSchedule[]): ChildSeriesGroup[] {
  const active = schedules
    .filter((s) => s.isActive && s.isValidated)
    .slice()
    .sort((a, b) => a.doseOrder - b.doseOrder);

  const usedIds = new Set<string>();
  const groups: ChildSeriesGroup[] = [];

  for (const def of SERIES_ORDER) {
    const matched = active.filter((s) => !usedIds.has(s.id) && def.match(s));
    if (matched.length > 0) {
      matched.forEach((m) => usedIds.add(m.id));
      groups.push({ id: def.id, label: def.label, schedules: matched });
    }
  }

  const remaining = active.filter((s) => !usedIds.has(s.id));
  if (remaining.length > 0) {
    groups.push({ id: 'OTHER', label: 'इतर लस डोस', schedules: remaining });
  }

  return groups;
}

/**
 * Computes the next selected schedule IDs array after toggling `scheduleId`,
 * enforcing strict sequential chain rules:
 * - Ticking requires previousDoseId to already be recorded or selected.
 * - Unticking cascades and removes all downstream dependent doses.
 */
export function toggleSequentialScheduleId(
  currentSelected: string[],
  scheduleId: string,
  schedules: VaccineSchedule[],
  alreadyRecordedIds: Set<string>
): string[] {
  if (alreadyRecordedIds.has(scheduleId)) return currentSelected;

  const byId = new Map(schedules.map((s) => [s.id, s]));
  const target = byId.get(scheduleId);
  if (!target) return currentSelected;

  const selectedSet = new Set(currentSelected);
  if (selectedSet.has(scheduleId)) {
    // Cascade untick all downstream doses depending on scheduleId
    const toRemove = new Set<string>([scheduleId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const id of selectedSet) {
        if (toRemove.has(id)) continue;
        const sch = byId.get(id);
        if (sch?.previousDoseId && toRemove.has(sch.previousDoseId)) {
          toRemove.add(id);
          changed = true;
        }
      }
    }
    return currentSelected.filter((id) => !toRemove.has(id));
  }

  // Verify prerequisite is either already recorded or currently selected
  if (
    target.previousDoseId &&
    !alreadyRecordedIds.has(target.previousDoseId) &&
    !selectedSet.has(target.previousDoseId)
  ) {
    return currentSelected;
  }

  return [...currentSelected, scheduleId];
}

/**
 * Computes the next selected Td codes array for Pregnant Woman previous vaccination,
 * enforcing Td-1 -> Td-2 sequential activation.
 */
export function toggleSequentialTdCode(
  currentSelected: PreviousTdCode[],
  code: PreviousTdCode,
  alreadyRecordedCodes: Set<string>
): PreviousTdCode[] {
  if (alreadyRecordedCodes.has(code)) return currentSelected;
  const set = new Set<PreviousTdCode>(currentSelected);

  if (set.has(code)) {
    set.delete(code);
    // Unticking TD_1 automatically unticks TD_2
    if (code === 'TD_1') {
      set.delete('TD_2');
    }
    return Array.from(set);
  }

  // TD_2 requires TD_1 to be already recorded or currently selected
  if (code === 'TD_2' && !alreadyRecordedCodes.has('TD_1') && !set.has('TD_1')) {
    return currentSelected;
  }

  set.add(code);
  return Array.from(set);
}

interface PreviousVaccinationChildProps {
  mode: 'CHILD';
  schedules: VaccineSchedule[];
  alreadyRecordedIds?: string[];
  selectedIds: string[];
  onChangeSelectedIds: (next: string[]) => void;
  onSave?: () => void;
  saving?: boolean;
  compact?: boolean;
  title?: string;
}

interface PreviousVaccinationWomanProps {
  mode: 'PREGNANT_WOMAN';
  alreadyRecordedCodes?: string[];
  selectedCodes: PreviousTdCode[];
  onChangeSelectedCodes: (next: PreviousTdCode[]) => void;
  onSave?: () => void;
  saving?: boolean;
  compact?: boolean;
  title?: string;
}

export type PreviousVaccinationTickSectionProps =
  | PreviousVaccinationChildProps
  | PreviousVaccinationWomanProps;

export const PreviousVaccinationTickSection: React.FC<PreviousVaccinationTickSectionProps> = (
  props
) => {
  const isChild = props.mode === 'CHILD';

  const childAlreadySet = useMemo(
    () => new Set(isChild ? props.alreadyRecordedIds || [] : []),
    [isChild, props]
  );
  const childSelectedSet = useMemo(
    () => new Set(isChild ? props.selectedIds : []),
    [isChild, props]
  );
  const childGroups = useMemo(
    () => (isChild ? groupChildSchedules(props.schedules) : []),
    [isChild, props]
  );
  const scheduleById = useMemo(
    () => new Map(isChild ? props.schedules.map((s) => [s.id, s]) : []),
    [isChild, props]
  );

  const womanAlreadySet = useMemo(
    () => new Set(!isChild ? props.alreadyRecordedCodes || [] : []),
    [isChild, props]
  );
  const womanSelectedSet = useMemo(
    () => new Set<PreviousTdCode>(!isChild ? props.selectedCodes : []),
    [isChild, props]
  );

  const selectedCount = isChild ? props.selectedIds.length : props.selectedCodes.length;

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <History className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {props.title ||
                (isChild
                  ? 'मागील घेतलेले लसीकरण टिकमार्क करा (दिनांक आवश्यक नाही)'
                  : 'मागील घेतलेले Td लसीकरण टिकमार्क करा (दिनांक आवश्यक नाही)')}
            </span>
          </div>
          <p className="text-[11px] text-slate-600">
            {isChild
              ? 'बाळाने आधीच घेतलेले डोस टिक करा — १ ला डोस टिक केल्यावर २ रा डोस, २ रा टिक केल्यावर ३ रा डोस आपोआप सक्रिय होईल.'
              : 'मातेने आधीच Td-1 घेतलेला असल्यास टिक करा — Td-1 टिक केल्यावर Td-2 डोस लगेच सक्रिय होईल. दिनांक आवश्यक नाही.'}
          </p>
        </div>

        {selectedCount > 0 && !props.onSave && (
          <span className="text-[11px] font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-md px-2 py-0.5">
            निवडलेले: {selectedCount} डोस
          </span>
        )}
      </div>

      {isChild ? (
        <div className={props.compact ? 'space-y-2' : 'space-y-2.5'}>
          {childGroups.map((group) => (
            <div
              key={group.id}
              className="rounded-lg bg-white border border-slate-200 px-3 py-2 flex flex-col sm:flex-row sm:items-center gap-2"
            >
              <div className="text-[11px] font-bold text-slate-700 sm:w-36 shrink-0">
                {group.label}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 flex-1">
                {group.schedules.map((sch, idx) => {
                  const isRecorded = childAlreadySet.has(sch.id);
                  const isSelected = childSelectedSet.has(sch.id);
                  const prereqMet =
                    !sch.previousDoseId ||
                    childAlreadySet.has(sch.previousDoseId) ||
                    childSelectedSet.has(sch.previousDoseId);
                  const isLocked = !isRecorded && !prereqMet;
                  const prevName = sch.previousDoseId
                    ? scheduleById.get(sch.previousDoseId)?.doseName || 'मागील डोस'
                    : '';

                  const showArrow =
                    idx > 0 &&
                    sch.previousDoseId &&
                    group.schedules[idx - 1]?.id === sch.previousDoseId;

                  return (
                    <React.Fragment key={sch.id}>
                      {showArrow && (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <label
                        title={
                          isRecorded
                            ? `${sch.doseName} आधीच नोंदवलेला आहे`
                            : isLocked
                              ? `आधी ${prevName} टिक करा`
                              : `${sch.doseName} मागील लसीकरण म्हणून टिक करा`
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium select-none transition-colors ${
                          isRecorded
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-default'
                            : isSelected
                              ? 'bg-teal-700 border-teal-700 text-white cursor-pointer'
                              : isLocked
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                : 'bg-white border-slate-300 text-slate-800 hover:border-teal-500 hover:bg-teal-50/40 cursor-pointer'
                        }`}
                      >
                        {isRecorded ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        ) : isLocked ? (
                          <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                        ) : (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={isLocked || props.saving}
                            onChange={() =>
                              props.onChangeSelectedIds(
                                toggleSequentialScheduleId(
                                  props.selectedIds,
                                  sch.id,
                                  props.schedules,
                                  childAlreadySet
                                )
                              )
                            }
                            className="w-3.5 h-3.5 accent-teal-600 shrink-0"
                          />
                        )}
                        <span className="whitespace-nowrap">{sch.doseName}</span>
                      </label>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg bg-white border border-slate-200 p-3 flex flex-wrap items-center gap-2">
          {/* Sequential Chain: TD_1 -> TD_2 */}
          {(['TD_1', 'TD_2'] as const).map((code, idx) => {
            const label = code === 'TD_1' ? 'Td-1 (१ ला डोस)' : 'Td-2 (२ रा डोस)';
            const isRecorded = womanAlreadySet.has(code);
            const isSelected = womanSelectedSet.has(code);
            const td1Done = womanAlreadySet.has('TD_1') || womanSelectedSet.has('TD_1');
            const isLocked = code === 'TD_2' && !isRecorded && !td1Done;

            return (
              <React.Fragment key={code}>
                {idx === 1 && <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                <label
                  title={
                    isRecorded
                      ? `${label} आधीच नोंदवलेला आहे`
                      : isLocked
                        ? 'आधी Td-1 टिक करा'
                        : `${label} मागील लसीकरण म्हणून टिक करा`
                  }
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold select-none transition-colors ${
                    isRecorded
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-default'
                      : isSelected
                        ? 'bg-teal-700 border-teal-700 text-white cursor-pointer'
                        : isLocked
                          ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                          : 'bg-white border-slate-300 text-slate-800 hover:border-teal-500 hover:bg-teal-50/40 cursor-pointer'
                  }`}
                >
                  {isRecorded ? (
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : isLocked ? (
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  ) : (
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={isLocked || props.saving}
                      onChange={() =>
                        props.onChangeSelectedCodes(
                          toggleSequentialTdCode(props.selectedCodes, code, womanAlreadySet)
                        )
                      }
                      className="w-4 h-4 accent-teal-600 shrink-0"
                    />
                  )}
                  <span>{label}</span>
                  {isRecorded && <span className="text-[10px] font-medium">(आधी नोंदवलेले)</span>}
                </label>
              </React.Fragment>
            );
          })}

          <span className="text-slate-300 mx-1 hidden sm:inline">|</span>

          {/* Independent Option: TD_BOOSTER */}
          {(() => {
            const code: PreviousTdCode = 'TD_BOOSTER';
            const isRecorded = womanAlreadySet.has(code);
            const isSelected = womanSelectedSet.has(code);
            return (
              <label
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold select-none transition-colors ${
                  isRecorded
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-default'
                    : isSelected
                      ? 'bg-teal-700 border-teal-700 text-white cursor-pointer'
                      : 'bg-white border-slate-300 text-slate-800 hover:border-teal-500 hover:bg-teal-50/40 cursor-pointer'
                }`}
              >
                {isRecorded ? (
                  <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                ) : (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={props.saving}
                    onChange={() =>
                      props.onChangeSelectedCodes(
                        toggleSequentialTdCode(props.selectedCodes, code, womanAlreadySet)
                      )
                    }
                    className="w-4 h-4 accent-teal-600 shrink-0"
                  />
                )}
                <span>Td-Booster (पुन्हा गर्भधारणा असल्यास)</span>
                {isRecorded && <span className="text-[10px] font-medium">(आधी नोंदवलेले)</span>}
              </label>
            );
          })()}
        </div>
      )}

      {props.onSave && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-600">
            {selectedCount > 0
              ? `जतन केल्यावर पुढील देय डोस आजच्या सत्रासाठी लगेच सक्रिय होईल.`
              : 'मागील घेतलेले डोस टिक करून जतन करा (दिनांक आवश्यक नाही).'}
          </span>
          <button
            type="button"
            disabled={selectedCount === 0 || props.saving}
            onClick={props.onSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {props.saving
              ? 'जतन होत आहे...'
              : `मागील लसीकरण जतन करा (${selectedCount})`}
          </button>
        </div>
      )}
    </div>
  );
};
