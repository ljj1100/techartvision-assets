(function (global) {
  'use strict';

  /**
   * 대한민국 근로소득세(지방소득세 10% 포함) 및 4대보험 공용 시뮬레이션 엔진 (2026 현행 ↔ 2027 개편 양방향 지원)
   *
   * [2026 현행 (2026 귀속 · 2027.01 연말정산 기준)]
   * - 국민연금: 근로자 4.75% (월 기준소득월액 상한 659만 원 / 하한 41만 원)
   * - 건강보험: 근로자 3.595% + 장기요양보험(건강보험료의 13.14%)
   * - 고용보험: 근로자 0.9%
   * - 식대 비과세: 월 20만 원 (연 240만 원)
   * - 소득세 과세표준: 6%(≤1,400만) / 15%(≤5,000만) / 24%(≤8,800만) / 35%(≤1.5억) ...
   *
   * [2027 개편 (2026.12.29 발표 「월급방위대」 1호 과제 + 2027.01 확정 4대보험)]
   * - 국민연금: 근로자 5.0% (전체 10.0%, 월 기준소득월액 상한 659만 원 / 하한 41만 원)
   * - 건강보험: 근로자 3.595% (전체 7.19% 동결) + 장기요양보험(건강보험료의 13.90%, 소득 대비 전체 0.9994%)
   * - 고용보험: 근로자 1.0% (전체 2.0%, 2026.12.29 국무회의 의결 확정)
   * - 식대 비과세: 월 25만 원 (연 300만 원, 사내 식대 월 20만 동결 시 mealCapMonthly=20 비교 지원)
   * - 소득세 과세표준(12.29 개편안): 6%(≤1,500만) / 15%(≤5,300만, 누진공제 135만) / 24%(≤8,800만, 누진공제 612만) ...
   * - 고소득 보완(12.29 개편안): 총급여 1.2억 초과자 근로소득세액공제 한도 축소(최저 한도 20만 → 0원 보완 반영)
   * - 복지포인트: 대법원 2024. 12. 24. 선고 2024두34122 판결 기준 근로소득 과세 합산(3단계 세액 분리 계산)
   */

  var REGIME_SPECS = {
    '2026': {
      key: '2026',
      label: '2026 현행',
      pensionRate: 0.0475,
      pensionMinMonthly: 410000,
      pensionMaxMonthly: 6590000,
      healthRate: 0.03595,
      careRatio: 0.1314,
      empRate: 0.009,
      defaultMealMonthlyWon: 200000,
      b1: 14000000,
      b2: 50000000,
      highIncomeCreditFloor: 200000
    },
    '2027': {
      key: '2027',
      label: '2027 개편 (12.29 세법·4대보험)',
      pensionRate: 0.05,
      pensionMinMonthly: 410000,
      pensionMaxMonthly: 6590000,
      healthRate: 0.03595,
      careRatio: 0.1390,
      empRate: 0.01,
      defaultMealMonthlyWon: 250000,
      b1: 15000000,
      b2: 53000000,
      highIncomeCreditFloor: 0
    }
  };

  function getRegimeSpec(regime) {
    return REGIME_SPECS[String(regime || '2026')] || REGIME_SPECS['2026'];
  }

  function calcEarnedDeduction(grossTaxableWon) {
    var g = Math.max(0, grossTaxableWon);
    var ded = 0;
    if (g <= 5000000) ded = g * 0.7;
    else if (g <= 15000000) ded = 3500000 + (g - 5000000) * 0.4;
    else if (g <= 45000000) ded = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) ded = 12000000 + (g - 45000000) * 0.05;
    else ded = 14750000 + (g - 100000000) * 0.02;
    return Math.min(20000000, ded);
  }

  function calcTaxCreditCap(grossTaxableWon, regime) {
    var spec = getRegimeSpec(regime);
    var g = Math.max(0, grossTaxableWon);
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(spec.highIncomeCreditFloor, 500000 - (g - 120000000) * 0.5);
  }

  function calcIncomeTax(taxableAnnualWon, annualInsDedWon, regime, pensionOnlyWon) {
    var spec = getRegimeSpec(regime);
    var g = Math.max(0, taxableAnnualWon);
    var ded = calcEarnedDeduction(g);
    var fullIns = annualInsDedWon != null ? Math.max(0, annualInsDedWon) : Math.min(g * 0.093, 9500000);
    var pensionOnly = pensionOnlyWon != null ? Math.max(0, Math.min(fullIns, pensionOnlyWon)) : Math.round(fullIns * 0.5);

    var b1 = spec.b1; // 14,000,000 (2026) or 15,000,000 (2027)
    var b2 = spec.b2; // 50,000,000 (2026) or 53,000,000 (2027)
    var p15 = b1 * 0.09;               // 1,260,000 or 1,350,000
    var p24 = p15 + b2 * 0.09;         // 5,760,000 or 6,120,000
    var shift = p24 - 5760000;         // 0 (2026) or +360,000 (2027)

    function evalOption(insDeduction, stdTaxCredit) {
      var base = Math.max(0, g - ded - 1500000 - insDeduction);
      var tax = 0, rateLabel = '6%';
      if (base <= b1) { tax = base * 0.06; rateLabel = '6%'; }
      else if (base <= b2) { tax = base * 0.15 - p15; rateLabel = '15%'; }
      else if (base <= 88000000) { tax = base * 0.24 - p24; rateLabel = '24%'; }
      else if (base <= 150000000) { tax = base * 0.35 - (15440000 + shift); rateLabel = '35%'; }
      else if (base <= 300000000) { tax = base * 0.38 - (19940000 + shift); rateLabel = '38%'; }
      else if (base <= 500000000) { tax = base * 0.40 - (25940000 + shift); rateLabel = '40%'; }
      else if (base <= 1000000000) { tax = base * 0.42 - (35940000 + shift); rateLabel = '42%'; }
      else { tax = base * 0.45 - (65940000 + shift); rateLabel = '45%'; }

      var credit = tax <= 1300000 ? tax * 0.55 : 715000 + (tax - 1300000) * 0.3;
      var creditCap = calcTaxCreditCap(g, spec.key);
      var incomeTax = Math.max(0, tax - Math.min(credit, creditCap) - stdTaxCredit);
      return { base: base, incomeTax: incomeTax, rateLabel: rateLabel };
    }

    // 소득세법 제59조의4 제9항: 건강·고용보험료 특별소득공제와 표준세액공제(13만 원)는 중복 불가 (유리한 쪽 자동 선택, 국민연금은 양쪽 모두 공제)
    var optSpecial = evalOption(fullIns, 0);
    var optStandard = evalOption(pensionOnly, 130000);
    var best = optSpecial.incomeTax <= optStandard.incomeTax ? optSpecial : optStandard;

    return {
      taxBase: Math.round(best.base),
      annualIncomeTax: Math.round(best.incomeTax),
      annualLocalTax: Math.round(best.incomeTax * 0.1),
      annualTax: Math.round(best.incomeTax * 1.1),
      rateLabel: best.rateLabel
    };
  }

  function simulate(cfg) {
    cfg = cfg || {};
    var spec = getRegimeSpec(cfg.regime);
    var baseMan = Math.max(0, Number(cfg.baseMan) || 0);
    var bonusMan = Math.max(0, Number(cfg.bonusMan) || 0);
    var welfareMan = Math.max(0, Number(cfg.welfareMan) || 0);
    var mealTaxFree = cfg.mealTaxFree !== false;
    var welfareTaxed = cfg.welfareTaxed !== false;
    var workHours = Math.max(1, Number(cfg.workHours) || 44.4);
    var mealMonthlyWon = cfg.mealCapMonthly != null
      ? Math.max(0, Number(cfg.mealCapMonthly) * 10000)
      : spec.defaultMealMonthlyWon;

    var baseAnnualWon = baseMan * 10000;
    var bonusWon = bonusMan * 10000;
    var welfareWon = welfareMan * 10000;
    var totalCashWon = baseAnnualWon + bonusWon;
    var totalCompWon = totalCashWon + welfareWon;

    var mealNonTaxWon = mealTaxFree ? Math.min(mealMonthlyWon * 12, baseAnnualWon) : 0;
    var welfareTaxableWon = welfareTaxed ? welfareWon : 0;

    var baseTaxableWon = Math.max(0, baseAnnualWon - mealNonTaxWon);
    var cashTaxableWon = Math.max(0, totalCashWon - mealNonTaxWon);
    var allTaxableWon = cashTaxableWon + welfareTaxableWon;

    var mBaseTaxable = baseTaxableWon / 12;
    var mPension = mBaseTaxable > 0
      ? Math.round(Math.min(spec.pensionMaxMonthly, Math.max(spec.pensionMinMonthly, mBaseTaxable)) * spec.pensionRate)
      : 0;
    var mHealth = Math.round(mBaseTaxable * spec.healthRate);
    var mCare = Math.round(mHealth * spec.careRatio);
    var mEmp = Math.round(mBaseTaxable * spec.empRate);
    var baseInsAnnual = (mPension + mHealth + mCare + mEmp) * 12;

    var annualPensionCap = Math.round(
      Math.min(spec.pensionMaxMonthly * 12, Math.max(spec.pensionMinMonthly * 12, cashTaxableWon)) * spec.pensionRate
    );
    var bonusPension = bonusWon > 0 ? Math.max(0, annualPensionCap - mPension * 12) : 0;
    var bonusHealth = Math.round(bonusWon * spec.healthRate);
    var bonusCare = Math.round(bonusHealth * spec.careRatio);
    var bonusEmp = Math.round(bonusWon * spec.empRate);
    var bonusIns = bonusPension + bonusHealth + bonusCare + bonusEmp;
    var annualIns = baseInsAnnual + bonusIns;

    // 3단계 세금 분리: 기본급(t0) / 기본급+성과급(t1) / 기본급+성과급+복지(t2)
    var basePensionAnnual = mPension * 12;
    var totalPensionAnnual = basePensionAnnual + bonusPension;
    var t0 = calcIncomeTax(baseTaxableWon, baseInsAnnual, spec.key, basePensionAnnual);
    var t1 = calcIncomeTax(cashTaxableWon, annualIns, spec.key, totalPensionAnnual);
    var t2 = calcIncomeTax(allTaxableWon, annualIns, spec.key, totalPensionAnnual);

    var bonusTax = Math.max(0, t1.annualTax - t0.annualTax);
    var welfareTax = Math.max(0, t2.annualTax - t1.annualTax);

    var mTax = Math.round(t0.annualTax / 12);
    var mDeduct = mPension + mHealth + mCare + mEmp + mTax;
    var monthlyNet = Math.max(0, Math.round(baseAnnualWon / 12 - mDeduct));
    var baseNetAnnual = monthlyNet * 12;

    var bonusNet = Math.max(0, bonusWon - bonusTax - bonusIns);
    var annualDeduct = annualIns + t2.annualTax;

    // 연간 현금 실수령은 월 원올림 오차 없이 (총 현금 급여 - 연간 4대보험 - 연간 총 결정세액)으로 정밀 산출
    var exactCashNet = Math.max(0, totalCashWon - annualDeduct);
    var annualNetTotal = Math.max(0, totalCompWon - annualDeduct);

    var hourly40 = Math.round(exactCashNet / (40 * 52));
    var hourlyCur = Math.round(exactCashNet / (workHours * 52));

    return {
      regime: spec.key,
      regimeLabel: spec.label,
      mealMonthlyWon: mealTaxFree ? mealMonthlyWon : 0,
      mealNonTaxWon: mealNonTaxWon,
      baseAnnualWon: baseAnnualWon,
      bonusWon: bonusWon,
      welfareWon: welfareWon,
      totalCashWon: totalCashWon,
      totalCompensation: totalCompWon,
      monthlyNet: monthlyNet,
      baseNetAnnual: baseNetAnnual,
      bonusNet: bonusNet,
      bonusTax: bonusTax,
      bonusIns: bonusIns,
      welfareTax: welfareTax,
      annualIns: annualIns,
      totalTax: t2.annualTax,
      annualDeduct: annualDeduct,
      annualNetCash: exactCashNet,
      annualNet: annualNetTotal,
      effRateCash: totalCashWon > 0 ? (annualDeduct / totalCashWon) * 100 : 0,
      effRate: totalCompWon > 0 ? (annualDeduct / totalCompWon) * 100 : 0,
      rateLabel: t2.rateLabel,
      mPension: mPension,
      mHealthCare: mHealth + mCare,
      mEmp: mEmp,
      mTax: mTax,
      hourly40: hourly40,
      hourlyCur: hourlyCur
    };
  }

  /**
   * 2026 현행 대비 2027 개편(12.29 월급방위대 과표·식대 감세 vs 2027 4대보험 3종 인상) 정밀 줄다리기 비교
   */
  function compareRegimes(cfg) {
    cfg = cfg || {};
    var base26 = Object.assign({}, cfg, { regime: '2026', mealCapMonthly: 20 });
    var meal27 = cfg.meal27Monthly != null ? Number(cfg.meal27Monthly) : 25;
    var next27 = Object.assign({}, cfg, { regime: '2027', mealCapMonthly: meal27 });
    var r26 = simulate(base26);
    var r27 = simulate(next27);
    return {
      r2026: r26,
      r2027: r27,
      taxDiffWon: r27.totalTax - r26.totalTax,       // 음수(-)면 세금 절감
      insDiffWon: r27.annualIns - r26.annualIns,     // 양수(+)면 4대보험 부담 증가
      netDiffAnnualWon: r27.annualNetCash - r26.annualNetCash, // 양수(+)면 연간 통장 실수령 증가
      netDiffMonthlyWon: r27.monthlyNet - r26.monthlyNet
    };
  }

  global.TAV_SALARY_2026 = {
    REGIME_SPECS: REGIME_SPECS,
    calcIncomeTax: calcIncomeTax,
    simulate: simulate,
    compareRegimes: compareRegimes
  };
})(typeof window !== 'undefined' ? window : globalThis);
