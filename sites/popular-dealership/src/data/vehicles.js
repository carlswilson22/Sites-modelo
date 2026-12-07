import { applyCatalogMedia } from '../../../../packages/merchant-core/src/utils/catalogMedia.js';
import { addDemoComparisonData } from '../../../../packages/merchant-core/src/utils/demoVehicleComparison.js';
﻿const catalogVehicles = [
  {
    id: 1,
    nome: "Chevrolet Tracker",
    versao: "1.2 Turbo Premier AT",
    categoria: "suv",
    marca: "Chevrolet",
    ano: "2023/2023",
    km: 22400,
    cambio: "Automático 6m",
    combustivel: "Flex",
    cor: "Branco Summit",
    portas: 4,
    motor: "1.2 Turbo 3 cil.",
    potencia: "133 cv",
    preco: 116900,
    precoOriginal: 122900,
    fipeReferencia: 121500,
    destaque: true,
    tag: "Oportunidade da Semana",
    parcela: { entrada: 35000, vezes: 48, valor: 2390 },
    tcoEstimadoAnual: {
      ipva: 4091,
      seguro: 3800,
      combustivel: 7200,
      revisoes: 1250,
      total: 16341
    },
    imagemPrincipal: "/images/FotoChevroletTracker.jpg",
    imagens: [
      "/images/FotoChevroletTracker.jpg",
      "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80"
    ],
    imagens360: [
      "/images/cars/sc-001/0.jpg",
      "/images/cars/sc-001/45.jpg",
      "/images/cars/sc-001/90.jpg",
      "/images/cars/sc-001/135.jpg",
      "/images/cars/sc-001/180.jpg",
      "/images/cars/sc-001/225.jpg",
      "/images/cars/sc-001/270.jpg",
      "/images/cars/sc-001/315.jpg"
    ],
    dossieOficial: {
      proprietarios: 1,
      sinistros: [],
      leilao: false,
      revisoesEmConcessionaria: true,
      recallPendente: false,
      quilometragemAutentica: true,
      dataUltimaRevisao: "14/01/2026",
      cidadeRegistro: "Brasília - DF"
    },
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "DN-89214-DF",
      perito: "Informado pela loja",
      estrutura: "Estrutura e longarinas originais e intocadas",
      pintura: "Pintura original de fábrica sem repinturas",
      mecanica: "Motor, injeção e transmissão revisados",
      sinistroLeilao: "Histórico limpo (Nada Consta)"
    },
    opcionais: [
      "Teto Solar Panorâmico",
      "Alerta de Colisão Frontal com Frenagem Autônoma",
      "Assistente de Estacionamento Park Assist",
      "Central MyLink 8\" com Apple CarPlay sem fio",
      "Bancos em Couro Bicolor",
      "Carregador de Celular por Indução"
    ],
    fichaTecnica: {
      consumoUrbano: "11,2 km/l (G)",
      consumoRodoviario: "13,5 km/l (G)",
      portaMalas: "393 Litros",
      tanque: "44 Litros",
      airbags: "6 Airbags",
      freios: "ABS + EBD + Controle de Estabilidade"
    }
  },
  {
    id: 2,
    nome: "Toyota Corolla Cross",
    versao: "2.0 XRE Dual VVT-iE Direct Shift",
    categoria: "suv",
    marca: "Toyota",
    ano: "2023/2024",
    km: 18900,
    cambio: "Automático CVT 10m",
    combustivel: "Flex",
    cor: "Prata Lua Nova",
    portas: 4,
    motor: "2.0 Dynamic Force 16V",
    potencia: "177 cv",
    preco: 142900,
    precoOriginal: 148900,
    fipeReferencia: 147200,
    destaque: true,
    tag: "Abaixo da FIPE",
    parcela: { entrada: 42000, vezes: 48, valor: 2890 },
    tcoEstimadoAnual: {
      ipva: 5001,
      seguro: 4200,
      combustivel: 7450,
      revisoes: 1100,
      total: 17751
    },
    imagemPrincipal: "/images/FotoCorollaCross.jpg",
    imagens: [
      "/images/FotoCorollaCross.jpg",
      "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80"
    ],
    imagens360: [
      "/images/cars/sc-002/0.jpg",
      "/images/cars/sc-002/45.jpg",
      "/images/cars/sc-002/90.jpg",
      "/images/cars/sc-002/135.jpg",
      "/images/cars/sc-002/180.jpg",
      "/images/cars/sc-002/225.jpg",
      "/images/cars/sc-002/270.jpg",
      "/images/cars/sc-002/315.jpg"
    ],
    dossieOficial: {
      proprietarios: 1,
      sinistros: [],
      leilao: false,
      revisoesEmConcessionaria: true,
      recallPendente: false,
      quilometragemAutentica: true,
      dataUltimaRevisao: "05/02/2026",
      cidadeRegistro: "Brasília - DF"
    },
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "DN-47102-DF",
      perito: "Informado pela loja",
      estrutura: "Integridade total atestada",
      pintura: "Original sem retoques",
      mecanica: "Revisão dos 20.000 km antecipada",
      sinistroLeilao: "Nada Consta"
    },
    opcionais: [
      "Toyota Safety Sense com Piloto Automático Adaptativo (ACC)",
      "Faróis Full LED com Projetores",
      "Chave Presencial Smart Entry e Partida Start/Stop",
      "Ar-condicionado Digital Automático com Saída Traseira",
      "Bancos Revestidos em Couro Preto",
      "Paddle Shift com Troca de Marchas no Volante"
    ],
    fichaTecnica: {
      consumoUrbano: "11,7 km/l (G)",
      consumoRodoviario: "13,0 km/l (G)",
      portaMalas: "440 Litros",
      tanque: "47 Litros",
      airbags: "7 Airbags (Inclusive Joelho)",
      freios: "Discos Ventilados Dianteiros e Sólidos Traseiros"
    }
  },
  {
    id: 3,
    nome: "Fiat Pulse",
    versao: "1.0 Turbo 200 Audace CVT",
    categoria: "suv",
    marca: "Fiat",
    ano: "2023/2023",
    km: 26500,
    cambio: "Automático CVT 7m",
    combustivel: "Flex",
    cor: "Cinza Strato com Teto Preto",
    portas: 4,
    motor: "1.0 Turbo 3 cil. T200",
    potencia: "130 cv",
    preco: 87900,
    precoOriginal: 91900,
    fipeReferencia: 90200,
    destaque: true,
    tag: "Super Econômico",
    parcela: { entrada: 25000, vezes: 48, valor: 1790 },
    tcoEstimadoAnual: {
      ipva: 3077,
      seguro: 3100,
      combustivel: 6800,
      revisoes: 950,
      total: 13927
    },
    imagemPrincipal: "/images/FotoFiatPulse.jpg",
    imagens: [
      "/images/FotoFiatPulse.jpg",
      "https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80"
    ],
    imagens360: [
      "/images/cars/sc-003/0.jpg",
      "/images/cars/sc-003/45.jpg",
      "/images/cars/sc-003/90.jpg",
      "/images/cars/sc-003/135.jpg",
      "/images/cars/sc-003/180.jpg",
      "/images/cars/sc-003/225.jpg",
      "/images/cars/sc-003/270.jpg",
      "/images/cars/sc-003/315.jpg"
    ],
    dossieOficial: {
      proprietarios: 1,
      sinistros: [],
      leilao: false,
      revisoesEmConcessionaria: true,
      recallPendente: false,
      quilometragemAutentica: true,
      dataUltimaRevisao: "22/11/2025",
      cidadeRegistro: "Goiânia - GO"
    },
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "DN-33190-GO",
      perito: "Informado pela loja",
      estrutura: "Estrutura e torre dos amortecedores originais",
      pintura: "Original de fábrica",
      mecanica: "Turbina e injeção direta 100% calibradas",
      sinistroLeilao: "Nada Consta"
    },
    opcionais: [
      "Frenagem Autônoma de Emergência (AEB)",
      "Alerta de Mudança de Faixa com Correção Ativa",
      "Carregador de Smartphone sem Fio (Wireless Charger)",
      "Faróis e Lanternas em LED",
      "Central Multimídia 10.1\" com GPS Nativo",
      "Câmera de Ré com Linhas Dinâmicas"
    ],
    fichaTecnica: {
      consumoUrbano: "12,0 km/l (G)",
      consumoRodoviario: "14,4 km/l (G)",
      portaMalas: "370 Litros",
      tanque: "47 Litros",
      airbags: "4 Airbags",
      freios: "ABS com EBD e Assistente de Partida em Rampa"
    }
  },
  {
    id: 4,
    nome: "Volkswagen Polo",
    versao: "1.0 TSI Highline 170 TSI AT",
    categoria: "hatch",
    marca: "Volkswagen",
    ano: "2023/2024",
    km: 21300,
    cambio: "Automático 6m",
    combustivel: "Flex",
    cor: "Cinza Platinum Metálico",
    portas: 4,
    motor: "1.0 Turbo TSI",
    potencia: "116 cv",
    preco: 93900,
    precoOriginal: 97900,
    fipeReferencia: 96400,
    destaque: true,
    tag: "Líder de Categoria",
    parcela: { entrada: 28000, vezes: 48, valor: 1890 },
    tcoEstimadoAnual: {
      ipva: 3286,
      seguro: 3300,
      combustivel: 6500,
      revisoes: 990,
      total: 14076
    },
    imagemPrincipal: "/images/FotoPoloTSI.jpg",
    imagens: [
      "/images/FotoPoloTSI.jpg",
      "https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80"
    ],
    imagens360: [
      "/images/cars/sc-004/0.jpg",
      "/images/cars/sc-004/45.jpg",
      "/images/cars/sc-004/90.jpg",
      "/images/cars/sc-004/135.jpg",
      "/images/cars/sc-004/180.jpg",
      "/images/cars/sc-004/225.jpg",
      "/images/cars/sc-004/270.jpg",
      "/images/cars/sc-004/315.jpg"
    ],
    dossieOficial: {
      proprietarios: 1,
      sinistros: [],
      leilao: false,
      revisoesEmConcessionaria: true,
      recallPendente: false,
      quilometragemAutentica: true,
      dataUltimaRevisao: "18/12/2025",
      cidadeRegistro: "Brasília - DF"
    },
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "DN-11928-DF",
      perito: "Informado pela loja",
      estrutura: "Estrutura e assoalho intactos",
      pintura: "Original sem detalhes",
      mecanica: "Revisão dos 20 mil km carimbada",
      sinistroLeilao: "Nada Consta"
    },
    opcionais: [
      "Painel Digital Active Info Display de 10,25\"",
      "Central Multimídia VW Play 10.1\" com Apps Integrados",
      "Ar-condicionado Digital Climatronic Touch",
      "Faróis em LED com DRL Integrado",
      "Rodas de Liga Leve Aro 16 diamantadas",
      "Sensor de Estacionamento Dianteiro e Traseiro com Câmera"
    ],
    fichaTecnica: {
      consumoUrbano: "12,2 km/l (G)",
      consumoRodoviario: "15,1 km/l (G)",
      portaMalas: "300 Litros",
      tanque: "52 Litros",
      airbags: "4 Airbags",
      freios: "ABS + Controle de Tração ASR"
    }
  },
  {
    id: 5,
    nome: "Hyundai HB20",
    versao: "1.0 TGDI Platinum Plus AT",
    categoria: "hatch",
    marca: "Hyundai",
    ano: "2023/2023",
    km: 24100,
    cambio: "Automático 6m",
    combustivel: "Flex",
    cor: "Azul Sapphire Metálico",
    portas: 4,
    motor: "1.0 Turbo GDI 12V",
    potencia: "120 cv",
    preco: 88900,
    precoOriginal: 92500,
    fipeReferencia: 91100,
    destaque: false,
    tag: "Top de Linha",
    parcela: { entrada: 26000, vezes: 48, valor: 1810 },
    tcoEstimadoAnual: {
      ipva: 3111,
      seguro: 3200,
      combustivel: 6700,
      revisoes: 890,
      total: 13901
    },
    imagemPrincipal: "/images/FotoHyundaiHB20.jpg",
    imagens: [
      "/images/FotoHyundaiHB20.jpg",
      "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80"
    ],
    imagens360: [
      "/images/cars/sc-005/0.jpg",
      "/images/cars/sc-005/45.jpg",
      "/images/cars/sc-005/90.jpg",
      "/images/cars/sc-005/135.jpg",
      "/images/cars/sc-005/180.jpg",
      "/images/cars/sc-005/225.jpg",
      "/images/cars/sc-005/270.jpg",
      "/images/cars/sc-005/315.jpg"
    ],
    dossieOficial: {
      proprietarios: 1,
      sinistros: [],
      leilao: false,
      revisoesEmConcessionaria: true,
      recallPendente: false,
      quilometragemAutentica: true,
      dataUltimaRevisao: "10/01/2026",
      cidadeRegistro: "Brasília - DF"
    },
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "DN-66201-DF",
      perito: "Informado pela loja",
      estrutura: "Longarinas e teto originais",
      pintura: "Original Sapphire Blue",
      mecanica: "Garantia de fábrica de 5 anos até 2028",
      sinistroLeilao: "Nada Consta"
    },
    opcionais: [
      "Pacote ADAS SmartSense com Assistente de Ponto Cego",
      "Alerta de Saída Segura e Tráfego Cruzado Traseiro",
      "Bancos Revestidos em Couro Bicolor Cinza e Preto",
      "Carregador sem fio para Celular por Indução",
      "Ar-condicionado Digital com Display Moderno",
      "Partida Remota do Motor pela Chave Presencial"
    ],
    fichaTecnica: {
      consumoUrbano: "12,1 km/l (G)",
      consumoRodoviario: "14,3 km/l (G)",
      portaMalas: "300 Litros",
      tanque: "50 Litros",
      airbags: "6 Airbags",
      freios: "ABS com EBD e Sinalização de Parada de Emergência"
    }
  },
  {
    id: 6,
    nome: "Jeep Compass",
    versao: "1.3 Turbo T270 Longitude AT",
    categoria: "suv",
    marca: "Jeep",
    ano: "2023/2023",
    km: 29800,
    cambio: "Automático 6m",
    combustivel: "Flex",
    cor: "Preto Carbon",
    portas: 4,
    motor: "1.3 Turbo T270 4 cil.",
    potencia: "185 cv",
    preco: 139900,
    precoOriginal: 145000,
    fipeReferencia: 144500,
    destaque: false,
    tag: "Conforto Premium",
    parcela: { entrada: 40000, vezes: 48, valor: 2850 },
    tcoEstimadoAnual: {
      ipva: 4896,
      seguro: 4100,
      combustivel: 7900,
      revisoes: 1350,
      total: 18246
    },
    imagemPrincipal: "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=1200&q=80"
    ],
    imagens360: [
      "/images/cars/sc-001/0.jpg",
      "/images/cars/sc-001/45.jpg",
      "/images/cars/sc-001/90.jpg",
      "/images/cars/sc-001/135.jpg",
      "/images/cars/sc-001/180.jpg",
      "/images/cars/sc-001/225.jpg",
      "/images/cars/sc-001/270.jpg",
      "/images/cars/sc-001/315.jpg"
    ],
    dossieOficial: {
      proprietarios: 1,
      sinistros: [],
      leilao: false,
      revisoesEmConcessionaria: true,
      recallPendente: false,
      quilometragemAutentica: true,
      dataUltimaRevisao: "02/09/2025",
      cidadeRegistro: "Anápolis - GO"
    },
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "DN-99410-GO",
      perito: "Informado pela loja",
      estrutura: "Estrutura intacta",
      pintura: "Original Preto Carbon",
      mecanica: "Motor T270 revisado com fluido e filtros novos",
      sinistroLeilao: "Nada Consta"
    },
    opcionais: [
      "Central Multimídia Uconnect de 10.1\" com Espelhamento sem fio",
      "Quadro de Instrumentos Full Digital de 7\"",
      "Bancos em Couro Preto com Apoio de Braço Central",
      "Freio de Estacionamento Eletrônico com Auto Hold",
      "Ar-condicionado Dual Zone Automático",
      "Rodas de Liga Leve Aro 18 com Pneus Novos"
    ],
    fichaTecnica: {
      consumoUrbano: "10,5 km/l (G)",
      consumoRodoviario: "12,8 km/l (G)",
      portaMalas: "476 Litros",
      tanque: "60 Litros",
      airbags: "6 Airbags",
      freios: "Discos Ventilados Dianteiros e Sólidos Traseiros"
    }
  }
];

export const vehiclesData = catalogVehicles.map((vehicle, index) => addDemoComparisonData(applyCatalogMedia(vehicle), index));
