(() => {
  const TOPICS = { float: "浮動小数点", ip: "IPアドレス", bits: "ビット演算" };

  const GUIDE = [
    {
      id: "normalize",
      topic: "float",
      title: "2進数の正規化",
      diagram: ["110.1₂ = 1.101₂ × 2²", "小数点を左へ2桁 → 指数は2"],
      text: "0以外の数を、先頭が1の 1.xxx₂ × 2の整数乗に直す。小数点を左に動かした桁数だけ指数を増やし、右に動かすと減らす。",
      example: "101₂ = 1.01₂ × 2²",
    },
    {
      id: "restore",
      topic: "float",
      title: "値を復元",
      diagram: ["1.01₂ × 2²", "小数点を右へ2桁 → 101₂"],
      text: "正の指数では小数点を右へ、負の指数では左へ動かし、各桁の重みを足して10進数に直す。",
      example: "1.01₂ × 2² = 101₂ = 5",
    },
    {
      id: "align",
      topic: "float",
      title: "指数を揃える",
      diagram: ["1.1₂ × 2²", "= 0.11₂ × 2³"],
      text: "指数を1増やすとき、値を保つために仮数の小数点を左へ1桁動かす。",
      example: "1.01₂ × 2² = 0.101₂ × 2³",
    },
    {
      id: "float-add",
      topic: "float",
      title: "浮動小数点の加算",
      diagram: ["1.0₂ × 2² + 1.0₂ × 2²", "= 10.0₂ × 2² = 1.0₂ × 2³"],
      text: "指数を揃えて仮数を足し、必要なら正規化する。",
      example: "1.0₂ × 2¹ + 1.0₂ × 2¹ = 1.0₂ × 2²",
    },
    {
      id: "float-arithmetic",
      topic: "float",
      title: "指数の異なる加減算",
      diagram: ["1.1₂ × 2² − 1.0₂ × 2¹", "= (1.1₂ − 0.1₂) × 2² = 1.0₂ × 2²"],
      text: "小さい指数の仮数をずらして指数を揃え、加減算して正規化する。",
      example: "1.0₂ × 2² + 1.0₂ × 2¹ = 1.1₂ × 2²",
    },
    {
      id: "ieee",
      topic: "float",
      title: "IEEE 754 単精度の正規数",
      diagram: [
        "符号 1ビット | 指数部 8ビット | 仮数部 23ビット",
        "値 = (−1)^符号 × 1.仮数部₂ × 2^(指数部−127)",
      ],
      text: "符号ビットは0なら正、1なら負。指数部を10進数にして127を引く。正規数の仮数は先頭の1を省略し、小数点以下1桁目の重みは1/2。",
      example: "0 | 01111111 | 000… は +1.0 × 2⁰ = 1",
    },
    {
      id: "cidr",
      topic: "ip",
      title: "マスクからCIDRへ",
      diagram: ["255.255.255.240 → 最後は 11110000₂", "1は24 + 4 = 28個 → /28"],
      text: "マスクの1を数える。先頭の255が3個なら24個で、最後の8ビットの1を加える。",
      example: "255.255.255.248 → /29",
    },
    {
      id: "router-if",
      topic: "ip",
      title: "ルーターの割当IP",
      diagram: [
        "/28: .32 ～ .47",
        "割当可能 .33 ～ .46 → 先頭は .33、末尾は .46",
      ],
      text: "区切り幅は 2^(32−プレフィックス)。対象IPの末尾の数以下で最大の幅の倍数がブロック先頭、末尾は先頭＋幅−1。両端を除き、指定された先頭または末尾のIPを選ぶ。",
      example: "192.0.2.37/28 の先頭の割当IPは 192.0.2.33",
    },
    {
      id: "mask",
      topic: "ip",
      title: "CIDRとマスク",
      diagram: ["/26 → 先頭26ビットが1", "最後の8ビット: 11000000₂ = 192"],
      text: "IPv4は32ビット。CIDRの数だけ先頭から1を並べ、8ビットずつ10進数にする。",
      example: "/27 → 255.255.255.224",
    },
    {
      id: "hosts",
      topic: "ip",
      title: "割当可能な数",
      diagram: ["ホスト部 h ビット → 2ʰ 個", "通常のLAN: 2ʰ − 2 個"],
      text: "ホスト部のビット数 h は 32−プレフィックス（/の後の数）。通常のLANではネットワークとブロードキャストを除く。ルーターが1個使う場合はさらに1個引く。これはIPの数で、無線の同時接続限界ではない。",
      example: "/29 は 8 − 2 = 6 個、ルーターに1個使えば残り5個",
    },
    {
      id: "address",
      topic: "ip",
      title: "ネットワークと端のアドレス",
      diagram: [
        "/28 の区切りは16個",
        ".32 ～ .47 → ネットワーク .32、ブロードキャスト .47",
      ],
      text: "区切り幅は 2^(32−プレフィックス)。対象IPの末尾の数以下で最大の幅の倍数がブロック先頭。末尾は先頭＋幅−1。先頭がネットワーク、末尾がブロードキャストで、その間が通常の割当範囲。",
      example: "192.0.2.37/28 の割当範囲は .33 ～ .46",
    },
    {
      id: "convert",
      topic: "bits",
      title: "2進数と10進数",
      diagram: ["各桁の重み: 8 4 2 1", "1010₂ = 8 + 2 = 10"],
      text: "1の立つ桁の重みを足す。10進数からは重みを順に引いて1を立てる。",
      example: "1101₂ = 8 + 4 + 1 = 13",
    },
    {
      id: "add",
      topic: "bits",
      title: "2進数の足し算",
      diagram: ["1 + 1 = 10₂", "1 + 1 + 繰上り1 = 11₂"],
      text: "右から足す。1＋1は0を書いて1を繰り上げる。さらに繰上り1がある場合は 11₂ なので1を書いて1を繰り上げる。",
      example: "101₂ + 11₂ = 1000₂",
    },
    {
      id: "shift",
      topic: "bits",
      title: "ビットシフト",
      diagram: ["0011₂ << 1 → 0110₂", "空いた下位ビットには0"],
      text: "左に1桁動かすと、あふれがなければ2倍。固定幅では左端からはみ出たビットを捨てる。",
      example: "4ビットの 0011 << 1 = 0110",
    },
    {
      id: "complement",
      topic: "bits",
      title: "2の補数",
      diagram: ["4ビットの 0011 を反転 → 1100", "1を足す → 1101（−3）"],
      text: "決められた幅で全ビットを反転し1を足すと、対応する負の数を表せる。",
      example: "4ビットで −2 は 1110",
    },
  ];

  const guideVisuals = {
    normalize: [
      ["元の数", "101₂"],
      ["仮数", "1.01₂"],
      ["指数", "2"],
    ],
    restore: [
      ["仮数", "1.01₂"],
      ["指数", "2"],
      ["復元後", "101₂ = 5"],
    ],
    align: [
      ["もとの指数", "2"],
      ["仮数を半分", "1.1₂ → 0.11₂"],
      ["新しい指数", "3"],
    ],
    "float-add": [
      ["仮数の和", "1.0₂ + 1.0₂"],
      ["仮数", "10.0₂"],
      ["正規化", "1.0₂ × 2³"],
    ],
    "float-arithmetic": [
      ["指数を揃える", "1.1₂ − 0.1₂"],
      ["仮数の差", "1.0₂"],
      ["指数", "2"],
    ],
    ieee: [
      ["符号", "0"],
      ["指数部", "01111111"],
      ["仮数部", "000…"],
    ],
    cidr: [
      ["先頭3組", "24個の1"],
      ["最後の組", "11110000"],
      ["1の合計", "28個"],
    ],
    "router-if": [
      ["ネットワーク", ".32"],
      ["割当範囲", ".33 ～ .46"],
      ["ブロードキャスト", ".47"],
    ],
    mask: [
      ["第1組", "255"],
      ["第2組", "255"],
      ["第3組", "255"],
      ["第4組", "192"],
    ],
    hosts: [
      ["全体", "8個"],
      ["両端を除く", "6個"],
      ["ルーターに1個", "残り5個"],
    ],
    address: [
      ["ネットワーク", ".32"],
      ["割当範囲", ".33 ～ .46"],
      ["ブロードキャスト", ".47"],
    ],
    convert: [
      ["8の位", "1"],
      ["4の位", "0"],
      ["2の位", "1"],
      ["1の位", "0"],
    ],
    add: [
      ["足す", "1 + 1 + 1"],
      ["書く", "1"],
      ["繰り上げ", "1"],
    ],
    shift: [
      ["元の値", "0011"],
      ["左へ1桁", "0110"],
      ["右端", "0を入れる"],
    ],
    complement: [
      ["もとの数", "0011"],
      ["反転", "1100"],
      ["1を足す", "1101"],
    ],
  };
  for (const guide of GUIDE) guide.visual = guideVisuals[guide.id];

  const binary = (n) => n.toString(2);
  const padded = (n, width) => binary(n).padStart(width, "0");
  const question = (
    skill,
    prompt,
    signal,
    answer,
    entryKind,
    hint,
    explanation,
  ) => ({
    skill,
    prompt,
    signal,
    answer: String(answer),
    entryKind,
    hint,
    explanation,
  });

  function bank(topic, difficulty) {
    const level = { easy: 0, normal: 1, hard: 2 }[difficulty];
    const items = [];
    const add = (...args) => items.push(question(...args));
    for (let i = 0; i < 12; i++) {
      if (topic === "float") {
        if (level > 0) {
          const shift = 1 + (i % 3);
          const fraction = `0.${"0".repeat(shift - 1)}11`;
          add(
            "normalize",
            "1.1₂ × 2^□ に正規化する。指数を10進数で入力。",
            `${fraction}₂`,
            -shift,
            "integer",
            "右へ動かす桁数に注目。",
            `小数点を右へ${shift}桁動かすので指数は-${shift}。`,
          );
          add(
            "restore",
            "10進数の値を入力。",
            `1.1₂ × 2^-${shift}`,
            1.5 / 2 ** shift,
            "decimal",
            "1.1₂ は10進数で1.5。",
            `1.5 ÷ ${2 ** shift} = ${1.5 / 2 ** shift}。`,
          );
          const e = (i % 5) - 2;
          const subtract = i % 2 === 1;
          const result = subtract ? "1.0" : "1.1";
          add(
            "float-arithmetic",
            `計算結果を □₂ × 2^${e} と正規化する。仮数を2進数で入力。`,
            `${subtract ? "1.1" : "1.0"}₂ × 2^${e} ${subtract ? "−" : "+"} 1.0₂ × 2^${e - 1}`,
            result,
            "binaryFraction",
            "小さい指数の仮数を半分にして揃える。",
            `1.0₂ × 2^${e - 1} = 0.1₂ × 2^${e}。仮数を${subtract ? "引く" : "足す"}と ${result}₂。`,
          );
        }
        if (level === 2) {
          const sign = i % 2,
            exponent = 126 + (Math.floor(i / 3) % 3);
          const fraction =
            i % 2 ? "10000000000000000000000" : "00000000000000000000000";
          const field = `${sign} | ${padded(exponent, 8)} | ${fraction}`;
          if (i % 3 === 0)
            add(
              "ieee",
              "IEEE 754単精度の正規数。正なら0、負なら1を入力。",
              field,
              sign,
              "integer",
              "左端の符号ビットを確認。",
              `先頭ビットは${sign}なので${sign ? "負" : "正"}。`,
            );
          else if (i % 3 === 1)
            add(
              "ieee",
              "IEEE 754単精度の正規数。実際の指数を10進数で入力。",
              field,
              exponent - 127,
              "integer",
              "指数部から127を引く。",
              `${padded(exponent, 8)}₂ = ${exponent}、127を引くと${exponent - 127}。`,
            );
          else
            add(
              "ieee",
              "IEEE 754単精度の正規数。省略された先頭1を含む仮数を2進数で入力。",
              field,
              fraction[0] === "1" ? "1.1" : "1.0",
              "binaryFraction",
              "先頭の1を補う。",
              `仮数部の前に1.を補うと${fraction[0] === "1" ? "1.1" : "1.0"}₂。`,
            );
        }
        const n = 4 + i + level * 4,
          digits = binary(n),
          exp = digits.length - 1,
          mantissa = `1.${digits.slice(1)}`;
        add(
          "normalize",
          `${mantissa}₂ × 2^□ に正規化する。指数を10進数で入力。`,
          `${digits}₂`,
          exp,
          "integer",
          "小数点を左に動かした桁数を数える。",
          `${digits}₂ = ${mantissa}₂ × 2^${exp}。`,
        );
        const value = n * 2 ** level;
        add(
          "restore",
          "10進数の値を入力。",
          `${mantissa}₂ × 2^${exp + level}`,
          value,
          "decimal",
          "小数点を指数の桁数だけ移す。",
          `${mantissa}₂ × 2^${exp} = ${n}、さらに${2 ** level}倍で${value}。`,
        );
        add(
          "align",
          `値を変えずに □₂ × 2^${exp + 1} とする。仮数を2進数で入力。`,
          `${mantissa}₂ × 2^${exp}`,
          `0.${digits}`,
          "binaryFraction",
          "指数を1増やすと仮数は半分。",
          `指数を1増やし仮数を半分にすると 0.${digits}₂ × 2^${exp + 1}。`,
        );
        const e = i + level;
        add(
          "float-add",
          "和を正規化して 1.0₂ × 2^□ とする。指数を10進数で入力。",
          `1.0₂ × 2^${e} + 1.0₂ × 2^${e}`,
          e + 1,
          "integer",
          "仮数の和を正規化する。",
          `仮数の和は10.0₂、正規化すると1.0₂ × 2^${e + 1}。`,
        );
      }
      if (topic === "ip") {
        const prefixes =
          level === 0
            ? [24, 28, 29]
            : level === 1
              ? [26, 27, 28, 29]
              : [25, 26, 27, 28, 29, 30];
        const prefix = prefixes[i % prefixes.length],
          size = 2 ** (32 - prefix),
          mask = 256 - size;
        const start = Math.floor(((i * 19) % 240) / size) * size,
          host = start + 1 + (i % (size - 2)),
          end = start + size - 1,
          base = "192.0.2.";
        add(
          "mask",
          "サブネットマスクの末尾の1組を10進数で入力（先頭3組は255.255.255）。",
          `IPv4 /${prefix}`,
          mask,
          "integer",
          "最後の8ビットの1を数える。",
          `最後の組は ${mask}、マスクは255.255.255.${mask}。`,
        );
        if (level === 2) {
          add(
            "cidr",
            "CIDRのスラッシュの後の数を入力。",
            `255.255.255.${mask}`,
            prefix,
            "integer",
            "マスクの1の数を数える。",
            `先頭24個と最後の${prefix - 24}個を合わせて/${prefix}。`,
          );
          const last = i % 2 === 1,
            assigned = last ? end - 1 : start + 1;
          add(
            "router-if",
            `ルーターに割当可能な${last ? "末尾" : "先頭"}のIPの末尾1組を入力（先頭3組は192.0.2）。`,
            `${base}${host}/${prefix}`,
            assigned,
            "integer",
            "ブロックの両端を除く。",
            `ブロックは .${start}〜.${end}。両端を除いた${last ? "末尾" : "先頭"}は .${assigned}。`,
          );
        }
        const router = i % 2 === 1,
          available = size - 2 - Number(router);
        add(
          "hosts",
          router
            ? "通常のLANでルーターが1個使用。残りの端末へ割当可能なIP数を入力。"
            : "通常のLANでホストへ割当可能なIP数を入力。",
          `${base}${start}/${prefix}`,
          available,
          "integer",
          "両端と指定されたルーター分を除く。",
          `全${size}個から両端の2個${router ? "とルーターの1個" : ""}を除き${available}個。`,
        );
        const mode = i % 4,
          target = [start, end, start + 1, end - 1][mode];
        add(
          "address",
          `${["ネットワークアドレス", "ブロードキャストアドレス", "通常の割当可能な範囲の先頭", "通常の割当可能な範囲の末尾"][mode]}のIPの末尾1組を入力（先頭3組は192.0.2）。`,
          `${base}${host}/${prefix}`,
          target,
          "integer",
          "ブロックの先頭と末尾を求める。",
          `/${prefix}は${size}個ごとの区切り。ブロックは .${start}〜.${end}、割当可能な範囲は .${start + 1}〜.${end - 1}。`,
        );
      }
      if (topic === "bits") {
        const n = 3 + i + level * 4;
        add(
          "convert",
          "2進数を10進数にして入力。",
          `${binary(n)}₂`,
          n,
          "integer",
          "1が立つ桁の重みを足す。",
          `${binary(n)}₂ の各桁の重みを足すと${n}。`,
        );
        const a = 2 + i + level * 3,
          b = 2 + ((i * 3 + level) % 8),
          sum = a + b;
        add(
          "add",
          "2進数の和を入力。",
          `${binary(a)}₂ + ${binary(b)}₂`,
          binary(sum),
          "binary",
          "右から足して繰り上げる。",
          `${a} + ${b} = ${sum}、2進数では${binary(sum)}₂。`,
        );
        const shifted = (n << 1) & 255;
        add(
          "shift",
          "8ビットで左へ1桁シフトした結果を8桁で入力。",
          `${padded(n, 8)} << 1`,
          padded(shifted, 8),
          "binary",
          "右端に0を入れる。",
          `左へ1桁移して右端に0を入れると${padded(shifted, 8)}。`,
        );
        const v = 1 + (i % 7),
          width = level === 0 ? 4 : 8,
          result = 2 ** width - v;
        add(
          "complement",
          `${width}ビットの2の補数で負の数を表し、${width}桁で入力。`,
          `−${v}`,
          padded(result, width),
          "binary",
          "反転して1を足す。",
          `${padded(v, width)}を反転して1を足すと${padded(result, width)}。`,
        );
      }
    }
    return [
      ...new Map(items.map((q) => [`${q.prompt}|${q.signal}`, q])).values(),
    ];
  }

  function shuffled(items, rng) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function createDeck(topic, difficulty, rng = Math.random) {
    if (
      ![...Object.keys(TOPICS), "mix"].includes(topic) ||
      !["easy", "normal", "hard"].includes(difficulty) ||
      typeof rng !== "function"
    )
      throw new RangeError("出題条件が不正です");
    const topics = topic === "mix" ? Object.keys(TOPICS) : [topic];
    let queue = [],
      previous = "";
    return () => {
      if (!queue.length) {
        const pools = shuffled(
          topics.map((t) => {
            const groups = new Map();
            for (const q of shuffled(bank(t, difficulty), rng)) {
              if (!groups.has(q.skill)) groups.set(q.skill, []);
              groups.get(q.skill).push(q);
            }
            return shuffled([...groups.values()], rng);
          }),
          rng,
        );
        while (pools.some((p) => p.some((g) => g.length))) {
          for (const pool of pools) {
            const group = pool.shift();
            if (group) {
              if (group.length) queue.push(group.pop());
              if (group.length) pool.push(group);
            }
          }
        }
        if (
          queue.length > 1 &&
          `${queue[0].prompt}|${queue[0].signal}` === previous
        ) {
          const index = queue.findIndex(
            (q) => `${q.prompt}|${q.signal}` !== previous,
          );
          [queue[0], queue[index]] = [queue[index], queue[0]];
        }
      }
      const q = queue.shift();
      previous = `${q.prompt}|${q.signal}`;
      return q;
    };
  }

  function checkAnswer(q, value) {
    if (typeof value !== "string") return false;
    const input = value.trim().normalize("NFKC").replace(/−/g, "-");
    if (!input) return false;
    if (q.entryKind === "integer")
      return /^-?\d+$/.test(input) && BigInt(input) === BigInt(q.answer);
    const canonical = (s) => {
      const negative = s.startsWith("-");
      const [integer, fraction = ""] = (negative ? s.slice(1) : s).split(".");
      const whole = integer.replace(/^0+/, "") || "0";
      const tail = fraction.replace(/0+$/, "");
      return `${negative && (whole !== "0" || tail) ? "-" : ""}${whole}.${tail}`;
    };
    if (q.entryKind === "decimal")
      return (
        /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) &&
        canonical(input) === canonical(q.answer)
      );
    if (q.entryKind === "binary" || q.entryKind === "binaryFraction") {
      if (
        !(
          q.entryKind === "binary"
            ? /^[01]+$/
            : /^(?:[01]+(?:\.[01]*)?|\.[01]+)$/
        ).test(input)
      )
        return false;
      if (
        (q.skill === "shift" || q.skill === "complement") &&
        input.length !== q.answer.length
      )
        return false;
      return canonical(input) === canonical(q.answer);
    }
    return false;
  }

  globalThis.BitQuestions = { TOPICS, GUIDE, createDeck, checkAnswer };
})();
