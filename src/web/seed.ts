// Dados de teste fictícios: a JN Comercial com 30 dias de uso (produtos,
// vendas e pessoas inventados, só para experimentar o sistema).
// Tudo passa pelas regras do sistema (service.call), como se alguém tivesse
// operado o caixa de verdade. O relógio é simulado para espalhar o histórico.
import type { Service } from "../core/service";
import type { User } from "../shared/contracts";
import { calculate } from "../core/math";

export const TEST_LOGINS = [
  { login: "dono", password: "mercado123", role: "Proprietário" },
  { login: "gerente", password: "gerente123", role: "Gerente" },
  { login: "joao", password: "caixa1234", role: "Operador de caixa" },
  { login: "ana", password: "caixa1234", role: "Operadora de caixa" },
];
const TIMEZONE = "America/Sao_Paulo"; // UTC-3, sem horário de verão
const OFFSET = 3 * 3600_000;

// Gerador aleatório com semente: os dados saem iguais toda vez.
function random(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Código de barras EAN-13 com dígito verificador correto. */
export function ean13(first12: string) {
  const sum = [...first12].reduce(
    (s, d, i) => s + Number(d) * (i % 2 ? 3 : 1),
    0,
  );
  return first12 + ((10 - (sum % 10)) % 10);
}

type Item = [name: string, unit: "UN" | "KG", price: number];
const CATALOG: Record<string, Item[]> = {
  Mercearia: [
    ["Arroz branco tipo 1 5 kg", "UN", 2890],
    ["Arroz branco tipo 1 1 kg", "UN", 699],
    ["Feijão carioca 1 kg", "UN", 899],
    ["Feijão preto 1 kg", "UN", 949],
    ["Açúcar refinado 1 kg", "UN", 489],
    ["Açúcar cristal 2 kg", "UN", 899],
    ["Café torrado e moído 500 g", "UN", 2290],
    ["Café torrado e moído 250 g", "UN", 1290],
    ["Óleo de soja 900 ml", "UN", 789],
    ["Azeite extra virgem 500 ml", "UN", 3490],
    ["Macarrão espaguete 500 g", "UN", 459],
    ["Macarrão parafuso 500 g", "UN", 479],
    ["Farinha de trigo 1 kg", "UN", 599],
    ["Farinha de mandioca 1 kg", "UN", 789],
    ["Sal refinado 1 kg", "UN", 299],
    ["Molho de tomate 340 g", "UN", 349],
    ["Extrato de tomate 190 g", "UN", 429],
    ["Milho verde em lata 170 g", "UN", 399],
    ["Ervilha em lata 170 g", "UN", 399],
    ["Sardinha em lata 125 g", "UN", 649],
    ["Atum em lata 170 g", "UN", 899],
    ["Biscoito recheado chocolate 130 g", "UN", 329],
    ["Biscoito cream cracker 400 g", "UN", 579],
    ["Achocolatado em pó 400 g", "UN", 899],
    ["Leite em pó integral 400 g", "UN", 1890],
    ["Fubá mimoso 1 kg", "UN", 459],
    ["Aveia em flocos 200 g", "UN", 529],
    ["Tempero completo 300 g", "UN", 649],
  ],
  Hortifruti: [
    ["Banana prata", "KG", 649],
    ["Maçã gala", "KG", 1099],
    ["Laranja pera", "KG", 499],
    ["Tomate", "KG", 899],
    ["Batata inglesa", "KG", 599],
    ["Cebola", "KG", 549],
    ["Alho", "KG", 2990],
    ["Cenoura", "KG", 549],
    ["Mamão formosa", "KG", 799],
    ["Limão taiti", "KG", 699],
    ["Alface crespa (unidade)", "UN", 349],
    ["Cheiro-verde (maço)", "UN", 299],
  ],
  Bebidas: [
    ["Refrigerante cola 2 L", "UN", 1099],
    ["Refrigerante guaraná 2 L", "UN", 899],
    ["Refrigerante cola lata 350 ml", "UN", 499],
    ["Água mineral 500 ml", "UN", 250],
    ["Água mineral 1,5 L", "UN", 450],
    ["Suco de uva integral 1 L", "UN", 1290],
    ["Suco em pó laranja 25 g", "UN", 159],
    ["Cerveja pilsen lata 350 ml", "UN", 449],
    ["Cerveja pilsen long neck 330 ml", "UN", 649],
    ["Energético 250 ml", "UN", 999],
    ["Água de coco 1 L", "UN", 1190],
    ["Chá gelado limão 1,5 L", "UN", 799],
  ],
  Padaria: [
    ["Pão francês", "KG", 1690],
    ["Pão de forma tradicional 500 g", "UN", 899],
    ["Bisnaguinha 300 g", "UN", 799],
    ["Bolo de fubá (fatia)", "UN", 450],
    ["Rosca doce", "UN", 1290],
    ["Pão de queijo congelado 1 kg", "UN", 2490],
    ["Biscoito de polvilho 100 g", "UN", 549],
    ["Torrada integral 160 g", "UN", 649],
  ],
  Açougue: [
    ["Carne moída (patinho)", "KG", 4290],
    ["Alcatra", "KG", 5490],
    ["Costela bovina", "KG", 3290],
    ["Frango inteiro congelado", "KG", 1390],
    ["Peito de frango", "KG", 2190],
    ["Coxa e sobrecoxa", "KG", 1590],
    ["Linguiça toscana", "KG", 2490],
    ["Bisteca suína", "KG", 2390],
  ],
  "Frios e Laticínios": [
    ["Leite integral 1 L", "UN", 579],
    ["Leite desnatado 1 L", "UN", 599],
    ["Queijo muçarela", "KG", 4990],
    ["Presunto cozido", "KG", 3490],
    ["Manteiga com sal 200 g", "UN", 1290],
    ["Margarina 500 g", "UN", 899],
    ["Iogurte natural 170 g", "UN", 349],
    ["Iogurte de morango 1 L", "UN", 1090],
    ["Requeijão cremoso 200 g", "UN", 899],
    ["Ovos brancos (dúzia)", "UN", 1190],
    ["Creme de leite 200 g", "UN", 399],
    ["Leite condensado 395 g", "UN", 749],
    ["Mortadela", "KG", 1990],
    ["Queijo prato", "KG", 5290],
  ],
  Limpeza: [
    ["Sabão em pó 1,6 kg", "UN", 2190],
    ["Sabão em barra 5 un", "UN", 1290],
    ["Detergente líquido 500 ml", "UN", 279],
    ["Água sanitária 2 L", "UN", 699],
    ["Desinfetante lavanda 2 L", "UN", 899],
    ["Amaciante 2 L", "UN", 1490],
    ["Esponja multiuso 3 un", "UN", 499],
    ["Saco de lixo 50 L 10 un", "UN", 799],
    ["Limpador multiuso 500 ml", "UN", 649],
    ["Papel toalha 2 rolos", "UN", 749],
  ],
  Higiene: [
    ["Papel higiênico 12 rolos", "UN", 2290],
    ["Papel higiênico 4 rolos", "UN", 849],
    ["Creme dental 90 g", "UN", 499],
    ["Escova de dente", "UN", 699],
    ["Sabonete 85 g", "UN", 249],
    ["Shampoo 350 ml", "UN", 1490],
    ["Condicionador 350 ml", "UN", 1590],
    ["Desodorante aerosol 150 ml", "UN", 1390],
    ["Absorvente 8 un", "UN", 549],
    ["Fralda infantil M 24 un", "UN", 4290],
  ],
  Pet: [
    ["Ração para cães adultos 1 kg", "UN", 1890],
    ["Ração para gatos 1 kg", "UN", 2190],
    ["Areia higiênica 4 kg", "UN", 1490],
    ["Petisco para cães 65 g", "UN", 799],
    ["Ração para cães a granel", "KG", 1290],
  ],
};
const SUPPLIERS: Record<string, string> = {
  Mercearia: "Atacadão Central Distribuidora",
  Hortifruti: "Hortifruti Bom Preço",
  Bebidas: "Bebidas Rio Norte",
  Padaria: "Panificadora Trigo de Ouro",
  Açougue: "Frigorífico Boi Bom",
  "Frios e Laticínios": "Laticínios Serra Azul",
  Limpeza: "Limpa Mais Distribuidora",
  Higiene: "Limpa Mais Distribuidora",
  Pet: "Pet Atacado Amigo",
};

/** Produtos de teste com código interno e EAN-13 (iguais em toda instalação). */
export function testCatalog() {
  const leadingZero = new Set([3, 40, 77]);
  let n = 0;
  return Object.entries(CATALOG).flatMap(([category, items]) =>
    items.map(([name, unit, price]) => {
      n++;
      const barcode =
        unit === "KG"
          ? ""
          : leadingZero.has(n)
            ? ean13("00" + String(4500000000 + n * 137).slice(-10))
            : ean13(
                "7891" +
                  String(n * 7919)
                    .padStart(8, "0")
                    .slice(-8),
              );
      return { category, name, unit, price, code: String(1000 + n), barcode };
    }),
  );
}

export type SeedSummary = {
  products: number;
  sales: number;
  days: number;
  returns: number;
  belowMinimum: number;
  zeroed: number;
};

export function seedTestData(service: Service): SeedSummary {
  const rnd = random(20261216);
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const between = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

  // Relógio simulado: `new Date()` e `Date.now()` devolvem `clock`.
  const RealDate = Date;
  const realNow = RealDate.now();
  let clock = realNow;
  class FakeDate extends RealDate {
    constructor(...args: any[]) {
      if (args.length) super(...(args as [any]));
      else super(clock);
    }
    static now() {
      return clock;
    }
  }
  /** Meia-noite (horário de São Paulo) de `daysAgo` dias atrás, em ms UTC. */
  const localMidnight = (daysAgo: number) => {
    const d = new RealDate(realNow - OFFSET);
    return (
      RealDate.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) +
      OFFSET -
      daysAgo * 86400_000
    );
  };
  const at = (daysAgo: number, minutes: number) => {
    clock = Math.min(localMidnight(daysAgo) + minutes * 60_000, realNow - 1000);
  };
  (globalThis as any).Date = FakeDate;
  try {
    return run();
  } finally {
    (globalThis as any).Date = RealDate;
  }

  function run(): SeedSummary {
    const call = (cmd: any, input: any) => service.call(cmd, input);
    at(31, 8 * 60);
    // O "setup" da demonstração cria 8 produtos simples; aqui criamos os nossos.
    const demo = service.demo;
    service.demo = false;
    call("setup", {
      name: "JN Comercial",
      login: "dono",
      password: "mercado123",
      timezone: TIMEZONE,
    });
    service.demo = demo;
    service.set("demo", demo);
    const owner = service.user as User;
    const ids: Record<string, string> = { dono: owner.id };
    for (const [name, login, password, role] of [
      ["Gerente Carla", "gerente", "gerente123", "manager"],
      ["João (caixa)", "joao", "caixa1234", "operator"],
      ["Ana (caixa)", "ana", "caixa1234", "operator"],
    ])
      ids[login] = call("saveUser", {
        name,
        login,
        password,
        role,
        active: true,
      });
    const as = (login: string) => {
      const u = service.get(
        "SELECT id,name,login,role,active FROM users WHERE id=?",
        ids[login],
      );
      service.user = { ...u };
    };

    // ---- Produtos e estoque inicial ----
    type P = {
      id: string;
      unit: "UN" | "KG";
      price: number;
      category: string;
      minimum: number;
      weight: number;
    };
    const products: P[] = [];
    for (const {
      category,
      name,
      unit,
      price,
      code,
      barcode,
    } of testCatalog()) {
      const margin = 0.15 + rnd() * 0.3;
      const minimum =
        unit === "KG" ? between(3, 8) * 1000 : between(5, 12) * 1000;
      const id = call("saveProduct", {
        code,
        barcode,
        name,
        category,
        unit,
        price,
        cost: Math.round(price * (1 - margin)),
        minimum,
        active: true,
      });
      const initial =
        unit === "KG" ? between(20, 45) * 1000 : between(35, 90) * 1000;
      call("stock", {
        productId: id,
        kind: "initial",
        quantity: initial,
        reason: "Saldo inicial do cadastro",
      });
      // Itens do dia a dia saem mais.
      const weight =
        /Arroz|Feijão|Leite|Pão francês|Banana|Refrigerante|Ovos|Café|Açúcar|Tomate|Frango|Cerveja/.test(
          name,
        )
          ? 5
          : 1;
      products.push({ id, unit, price, category, minimum, weight });
    }
    const sellable = products.flatMap((p) => Array(p.weight).fill(p));
    const stockOf = (id: string) => service.product(id).stock as number;

    // ---- 30 dias de operação ----
    let sales = 0,
      returns = 0;
    const returnDays = new Map([
      [20, "Cliente desistiu de parte da compra"],
      [12, "Produto com defeito — devolução total"],
      [5, "Troca: item vencido"],
    ]);
    const differenceDays = new Map([
      [17, 250], // sobra de R$ 2,50
      [8, -780], // falta de R$ 7,80
    ]);
    const lossDays = new Map([
      [27, "Produto estragado"],
      [22, "Validade vencida"],
      [15, "Embalagem danificada"],
      [9, "Produto estragado"],
      [3, "Validade vencida"],
    ]);

    const sell = (daysAgo: number, minute: number, seller: string) => {
      at(daysAgo, minute);
      as(seller);
      const lines: any[] = [];
      const count = between(1, 7);
      for (let i = 0; i < count; i++) {
        const p = pick(sellable);
        if (lines.some((l) => l.productId === p.id)) continue;
        const quantity =
          p.unit === "KG" ? between(20, 250) * 10 : between(1, 3) * 1000;
        if (stockOf(p.id) < quantity) continue;
        lines.push({ productId: p.id, quantity, price: p.price, discount: 0 });
      }
      if (!lines.length) return null;
      const manager = service.user!.role !== "operator";
      let discount = 0;
      if (manager && rnd() < 0.35) discount = between(1, 5) * 50;
      const draftId = crypto.randomUUID();
      call("saveDraft", {
        id: draftId,
        items: lines,
        discount,
        customer:
          rnd() < 0.15
            ? pick(["Dona Maria", "Seu Antônio", "Cláudia", "Pedro", "Lúcia"])
            : "",
        status: "active",
      });
      const total = calculate(lines, discount).total;
      const r = rnd();
      let payments: any[];
      if (r < 0.36) {
        const bills = [200, 500, 1000, 2000, 5000, 10000];
        const tendered =
          rnd() < 0.3
            ? total
            : (bills.find((b) => b >= total) ?? Math.ceil(total / 1000) * 1000);
        payments = [
          { method: "cash", amount: tendered, reference: "", confirmed: false },
        ];
      } else if (r < 0.92 || total < 200) {
        const method = r < 0.66 ? "pix" : r < 0.84 ? "debit" : "credit";
        payments = [{ method, amount: total, reference: "", confirmed: true }];
      } else {
        const part = Math.floor(total / 2);
        payments = [
          { method: "pix", amount: part, reference: "", confirmed: true },
          {
            method: "cash",
            amount: Math.ceil((total - part) / 100) * 100,
            reference: "",
            confirmed: false,
          },
        ];
      }
      const sale = call("checkout", { draftId, payments, overrideReason: "" });
      sales++;
      return sale;
    };

    for (let day = 30; day >= 0; day--) {
      const today = day === 0;
      const weekday = new RealDate(
        localMidnight(day) - OFFSET + 12 * 3600_000,
      ).getUTCDay();
      const cashier = day % 2 ? "joao" : "ana";
      at(day, 7 * 60 + 45);
      as(cashier);
      call("openCash", { amount: between(15, 20) * 1000 });

      // Reposição às segundas e quintas.
      if (weekday === 1 || weekday === 4) {
        at(day, 7 * 60 + 50);
        as("gerente");
        for (const p of products) {
          if (stockOf(p.id) >= p.minimum * 2) continue;
          const perBox = p.unit === "KG" ? 10000 : 12000;
          call("stock", {
            productId: p.id,
            kind: "entry",
            quantity: perBox,
            boxes: between(2, 4),
            supplier: SUPPLIERS[p.category],
            reason: "Compra de reposição",
          });
        }
      }
      if (day % 6 === 2) {
        at(day, 9 * 60);
        as("gerente");
        call("cashMove", {
          kind: "supply",
          amount: 5000,
          reason: "Reforço de troco",
        });
      }

      const busy =
        weekday === 5
          ? [35, 50]
          : weekday === 6
            ? [45, 60]
            : weekday === 0
              ? [15, 25]
              : [18, 32];
      const total = today ? 10 : between(busy[0], busy[1]);
      const nowMinutes = Math.floor((realNow - localMidnight(0)) / 60_000);
      const end = today
        ? Math.max(8 * 60 + 30, Math.min(nowMinutes - 5, 20 * 60))
        : 20 * 60;
      let lastSale: any = null;
      for (let i = 0; i < total; i++) {
        const minute =
          8 * 60 + Math.floor(((end - 8 * 60) * (i + 1)) / (total + 1));
        const seller = rnd() < 0.1 ? "gerente" : cashier;
        lastSale = sell(day, minute, seller) ?? lastSale;
        if (
          i === Math.floor(total / 2) &&
          !today &&
          service.expected(service.cash().id) > 60000
        ) {
          as("gerente");
          call("cashMove", {
            kind: "withdraw",
            amount: 30000,
            reason: "Sangria para o cofre",
          });
        }
      }

      if (returnDays.has(day) && lastSale) {
        at(day, 19 * 60 + 30);
        as("gerente");
        const total = day === 12;
        const items = lastSale.items.map((i: any) => ({
          itemId: i.id,
          quantity: total ? i.quantity : i.unit === "UN" ? 1000 : i.quantity,
          restock: day !== 12,
        }));
        call("returnSale", {
          key: crypto.randomUUID(),
          saleId: lastSale.id,
          items: total ? items : items.slice(0, 1),
          reason: returnDays.get(day),
          method: lastSale.payments.some((p: any) => p.method === "cash")
            ? "cash"
            : lastSale.payments[0].method,
          confirmed: true,
        });
        returns++;
      }
      if (lossDays.has(day)) {
        at(day, 19 * 60 + 40);
        as("gerente");
        const p = pick(
          products.filter((x) =>
            ["Hortifruti", "Padaria", "Frios e Laticínios"].includes(
              x.category,
            ),
          ),
        );
        const q = p.unit === "KG" ? between(5, 20) * 100 : 1000;
        if (stockOf(p.id) >= q)
          call("stock", {
            productId: p.id,
            kind: "loss",
            quantity: q,
            reason: lossDays.get(day),
          });
      }
      if (!today) {
        at(day, 20 * 60 + 15);
        as(cashier);
        const expected = service.expected(service.cash().id);
        call("closeCash", {
          counted: Math.max(0, expected + (differenceDays.get(day) ?? 0)),
        });
      }
    }

    // ---- Situações de estoque para testar alertas ----
    at(0, Math.floor((realNow - localMidnight(0)) / 60_000) - 2);
    as("gerente");
    const adjustable = products.filter((p) => p.weight === 1);
    const low = adjustable.slice(0, 10);
    const zero = adjustable.slice(10, 13);
    for (const p of [...low, ...zero]) {
      const current = stockOf(p.id);
      const target = zero.includes(p)
        ? 0
        : p.unit === "UN"
          ? Math.floor(p.minimum / 2000) * 1000
          : Math.floor(p.minimum / 2);
      call("stock", {
        productId: p.id,
        kind: "inventory",
        quantity: target,
        expectedStock: current,
        reason: "Contagem de inventário",
      });
    }
    // Dois produtos fora de linha.
    for (const p of adjustable.slice(13, 15)) {
      const row = service.product(p.id);
      call("saveProduct", {
        id: p.id,
        code: row.code,
        barcode: row.barcode ?? "",
        name: row.name,
        category: row.category,
        unit: row.unit,
        price: row.price,
        cost: row.cost,
        minimum: row.minimum,
        active: false,
      });
    }
    service.user = null;
    return {
      products: products.length,
      sales,
      days: 31,
      returns,
      belowMinimum: low.length,
      zeroed: zero.length,
    };
  }
}

/** CSV de exemplo para testar a importação (produtos novos). */
export const SAMPLE_CSV = [
  "codigo;barras;nome;categoria;unidade;preco;custo;minimo;ativo",
  `2001;${ean13("789100020011")};Granola tradicional 800 g;Mercearia;UN;24,90;17,40;4;sim`,
  `2002;${ean13("789100020028")};Pipoca de micro-ondas 100 g;Mercearia;UN;3,99;2,60;10;sim`,
  `2003;${ean13("789100020035")};Suco de laranja 1 L;Bebidas;UN;9,90;6,80;6;sim`,
  "2004;;Abobrinha;Hortifruti;KG;6,49;3,90;3;sim",
  `2005;${ean13("789100020042")};Detergente neutro 5 L;Limpeza;UN;29,90;21,00;2;sim`,
].join("\n");
