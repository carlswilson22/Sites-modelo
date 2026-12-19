import { applyCatalogMedia } from '../../../../packages/merchant-core/src/utils/catalogMedia.js';
import { addDemoComparisonData } from '../../../../packages/merchant-core/src/utils/demoVehicleComparison.js';
﻿const catalogVehicles = [
  {
    id: 1,
    nome: "Porsche 911 GT3 RS",
    versao: "4.0 Weissach Package PDK",
    categoria: "esportivo",
    marca: "Porsche",
    ano: "2024/2024",
    km: 1850,
    cambio: "PDK 7 Velocidades",
    combustivel: "Gasolina Premium",
    cor: "Cinza Gelo com Rodas Douradas Neodímio",
    portas: 2,
    motor: "4.0 Boxer 6 cil. Aspirado",
    potencia: "525 cv",
    aceleracao: "3,2s (0-100 km/h)",
    preco: 2850000,
    blindado: false,
    destaque: true,
    tag: "Pronta Entrega VIP",
    parcela: { entrada: 850000, vezes: 48, valor: 49500 },
    imagemPrincipal: "https://images.unsplash.com/photo-1614162692292-7ac56d7f7f1e?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1614162692292-7ac56d7f7f1e?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1580273916550-e323be2ae537?auto=format&fit=crop&w=1200&q=80"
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
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "APX-911-RS",
      perito: "Perícia Cautelar Exotics",
      estrutura: "Monobloco e células de fibra de carbono intocadas",
      pintura: "Pintura original de fábrica com película PPF completa",
      mecanica: "Revisado na concessionária Porsche Oficial",
      sinistroLeilao: "Histórico 100% limpo com procedência alemã rastreada"
    },
    opcionais: [
      "Pacote Weissach com Teto e Capô em Fibra de Carbono Aparente",
      "Gaiola de Proteção em Titânio Leve",
      "Freios de Cerâmica PCCB com Pinças em Amarelo",
      "Sistema de Elevação de Eixo Dianteiro (Front Lift)",
      "Bancos Concha Integral em Fibra de Carbono com Alcantara",
      "Sistema de Som Burmester High-End 3D"
    ],
    fichaTecnica: {
      cilindrada: "3.996 cm³",
      torque: "47,4 kgfm a 6.300 rpm",
      velocidadeMaxima: "296 km/h",
      peso: "1.450 kg",
      tanque: "64 Litros",
      tracao: "Traseira com Vetorização de Torque PTV Plus"
    }
  },
  {
    id: 2,
    nome: "Ferrari F8 Tributo",
    versao: "3.9 V8 Biturbo F1",
    categoria: "esportivo",
    marca: "Ferrari",
    ano: "2023/2023",
    km: 3200,
    cambio: "F1 Dupla Embreagem 7m",
    combustivel: "Gasolina Premium",
    cor: "Rosso Corsa Tradizionale",
    portas: 2,
    motor: "3.9 V8 Biturbo",
    potencia: "720 cv",
    aceleracao: "2,9s (0-100 km/h)",
    preco: 3950000,
    blindado: false,
    destaque: true,
    tag: "Exclusivo Colecionador",
    parcela: { entrada: 1200000, vezes: 48, valor: 68000 },
    imagemPrincipal: "https://images.unsplash.com/photo-1583121274602-3e2820c69888?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1583121274602-3e2820c69888?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1592198084033-aade902d1aae?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1542282088-72c9c27ed0cd?auto=format&fit=crop&w=1200&q=80"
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
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "APX-F8-TRB",
      perito: "Perícia Maranello Certified",
      estrutura: "Estrutura tubular de alumínio espacial íntegra",
      pintura: "Rosso Corsa original de fábrica com cerâmica 9H",
      mecanica: "Manutenção programada Ferrari Genuine Maintenance 7 anos",
      sinistroLeilao: "Impecável, sem nenhum apontamento"
    },
    opcionais: [
      "Escudos Scuderia Ferrari nos Para-lamas em Cerâmica",
      "Interior Completo em Couro Nero com Costuras Giallo",
      "Volante em Fibra de Carbono com LEDs Indicadores de Troca",
      "Rodas Forjadas aro 20 em Titanium Grigio Corsa",
      "Câmeras Surround 360 e Sensores Ativos",
      "Escape Esportivo Tubi Style Homologado"
    ],
    fichaTecnica: {
      cilindrada: "3.902 cm³",
      torque: "78,5 kgfm a 3.250 rpm",
      velocidadeMaxima: "340 km/h",
      peso: "1.330 kg",
      tanque: "78 Litros",
      tracao: "Traseira com diferencial eletrônico E-Diff 3"
    }
  },
  {
    id: 3,
    nome: "Lamborghini Huracán EVO",
    versao: "5.2 V10 LP 640-4 Spyder",
    categoria: "esportivo",
    marca: "Lamborghini",
    ano: "2023/2024",
    km: 4100,
    cambio: "LDF Dupla Embreagem 7m",
    combustivel: "Gasolina Premium",
    cor: "Verde Mantis Perolizado",
    portas: 2,
    motor: "5.2 V10 Aspirado",
    potencia: "640 cv",
    aceleracao: "3,1s (0-100 km/h)",
    preco: 3680000,
    ownership_type: "parceiro",
    blindado: false,
    destaque: true,
    tag: "Configuração Rara",
    parcela: { entrada: 1100000, vezes: 48, valor: 63500 },
    imagemPrincipal: "https://images.unsplash.com/photo-1544829099-b9a0c07fad1a?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1544829099-b9a0c07fad1a?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=1200&q=80"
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
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "APX-HUR-640",
      perito: "Sant'Agata Cautelar",
      estrutura: "Chassi híbrido carbono/alumínio perfeito",
      pintura: "Pintura perolizada original de fábrica",
      mecanica: "Revisão recente realizada na concessionária",
      sinistroLeilao: "Sem restrições ou sinistros"
    },
    opcionais: [
      "Capota Retrátil Elétrica Eletro-Hidráulica Rápida",
      "Sistema de Dinâmica Veicular Integrada LDVI com Sensor Giros 3D",
      "Direção Integral em Todas as 4 Rodas (All-Wheel Steering)",
      "Sistema de Som Sensonum High Definition",
      "Freios Carbo-Cerâmicos CCB",
      "Pacote Estético Exterior em Preto Brilhante High Gloss"
    ],
    fichaTecnica: {
      cilindrada: "5.204 cm³",
      torque: "61,2 kgfm a 6.500 rpm",
      velocidadeMaxima: "325 km/h",
      peso: "1.542 kg",
      tanque: "83 Litros",
      tracao: "Integral permanente 4WD eletrônica"
    }
  },
  {
    id: 4,
    nome: "Mercedes-AMG G 63 Magno",
    versao: "4.0 V8 BiTurbo Blindada Nível III-A",
    categoria: "suv",
    marca: "Mercedes-Benz",
    ano: "2024/2024",
    km: 2600,
    cambio: "AMG SPEEDSHIFT TCT 9G",
    combustivel: "Gasolina",
    cor: "Preto Night Black Magno Fosco",
    portas: 4,
    motor: "4.0 V8 Biturbo AMG",
    potencia: "585 cv",
    aceleracao: "4,5s (0-100 km/h)",
    preco: 2450000,
    blindado: true,
    destaque: true,
    tag: "Blindagem Nível III-A",
    parcela: { entrada: 750000, vezes: 48, valor: 42000 },
    imagemPrincipal: "https://images.unsplash.com/photo-1520031441872-265e4ff70366?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1520031441872-265e4ff70366?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1618843479313-40f8afb4b4d8?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=1200&q=80"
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
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "APX-G63-MAG",
      perito: "Blindagem Certificada Exército Brasileiro",
      estrutura: "Chassi de longarinas reforçado, peso e calibração homologados",
      pintura: "Pintura Magno fosca impecável com PPF fosco",
      mecanica: "Motor e suspensão ativa AMG RIDE CONTROL revisados",
      sinistroLeilao: "Procedência comprovada concessionária Mercedes-Benz"
    },
    opcionais: [
      "Blindagem Nível III-A com Vidros AGP B33 Ultra Leves",
      "Pacote AMG Night Package II em Cromo Escurecido",
      "Rodas Forjadas AMG de 22 Polegadas em Preto Fosco",
      "Escapamento Esportivo Lateral Duplo AMG Performance",
      "Bancos Ativos Multicontorno com Massagem e Ventilação",
      "Sistema de Som Burmester Surround 590 Watts"
    ],
    fichaTecnica: {
      cilindrada: "3.982 cm³",
      torque: "86,7 kgfm a 2.500 rpm",
      velocidadeMaxima: "240 km/h (Limitada)",
      peso: "2.560 kg",
      tanque: "100 Litros",
      tracao: "4MATIC Integral com 3 Bloqueios de Diferencial 100%"
    }
  },
  {
    id: 5,
    nome: "McLaren 720S Spider",
    versao: "4.0 V8 BiTurbo Performance",
    categoria: "esportivo",
    marca: "McLaren",
    ano: "2023/2023",
    km: 3800,
    cambio: "SSG Dupla Embreagem 7m",
    combustivel: "Gasolina Premium",
    cor: "Papaya Spark McLaren Orange",
    portas: 2,
    motor: "4.0 V8 Biturbo M840T",
    potencia: "720 cv",
    aceleracao: "2,9s (0-100 km/h)",
    preco: 3590000,
    blindado: false,
    destaque: false,
    tag: "Chassi Carbono Monocage II-S",
    parcela: { entrada: 1050000, vezes: 48, valor: 62000 },
    imagemPrincipal: "https://images.unsplash.com/photo-1541348263662-e0c8de4259ba?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1541348263662-e0c8de4259ba?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=1200&q=80"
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
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "APX-MCL-720",
      perito: "Woking Technical Inspection",
      estrutura: "Monocage II-S em fibra de carbono intocada",
      pintura: "Papaya Spark com acabamento espelhado",
      mecanica: "Manutenção rigorosa e telemetria oficial",
      sinistroLeilao: "Totalmente limpo"
    },
    opcionais: [
      "Portas Diédricas com Abertura Vertical Suave",
      "Teto Rígido Retrátil em Vidro Eletrocrômico com Opacidade Variável",
      "Aerofólio Ativo com Função Aerofrenagem Airbrake",
      "Suspensão Hidráulica Proactive Chassis Control II",
      "Sistema de Escape Esportivo McLaren Stealth",
      "Acabamento Interno em Alcantara e Carbono Fosco"
    ],
    fichaTecnica: {
      cilindrada: "3.994 cm³",
      torque: "78,5 kgfm a 5.500 rpm",
      velocidadeMaxima: "341 km/h",
      peso: "1.332 kg",
      tanque: "72 Litros",
      tracao: "Traseira com diferencial aberto e Brake Steer"
    }
  },
  {
    id: 6,
    nome: "BMW M4 Competition",
    versao: "3.0 TwinPower Turbo M xDrive",
    categoria: "esportivo",
    marca: "BMW",
    ano: "2024/2024",
    km: 4900,
    cambio: "M Steptronic 8m com Drivelogic",
    combustivel: "Gasolina Premium",
    cor: "Isle of Man Green Metallic",
    portas: 2,
    motor: "3.0 6 em linha BiTurbo S58",
    potencia: "510 cv",
    aceleracao: "3,5s (0-100 km/h)",
    preco: 890000,
    blindado: false,
    destaque: false,
    tag: "Tração M xDrive",
    parcela: { entrada: 280000, vezes: 48, valor: 15400 },
    imagemPrincipal: "https://images.unsplash.com/photo-1555215695-3004980ad54e?auto=format&fit=crop&w=1200&q=80",
    imagens: [
      "https://images.unsplash.com/photo-1555215695-3004980ad54e?auto=format&fit=crop&w=1200&q=80",
      "https://images.unsplash.com/photo-1580273916550-e323be2ae537?auto=format&fit=crop&w=1200&q=80",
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
    laudoCautelar: {
      status: "Não informado",
      codigoLaudo: "APX-M4-COMP",
      perito: "BMW M Certified",
      estrutura: "Estrutura e suspensão calibradas sem detalhes",
      pintura: "Original Isle of Man Green com vitrificação",
      mecanica: "Garantia de fábrica ativa",
      sinistroLeilao: "Impecável"
    },
    opcionais: [
      "Bancos Esportivos M em Couro Merino Laranja Kyalami",
      "Teto em Fibra de Carbono CFRP",
      "Faróis BMW Laserlight com Alcance de 650 Metros",
      "Diferencial Ativo M com Modos 4WD, 4WD Sport e 2WD Puro",
      "Sistema de Som Harman Kardon Surround",
      "Head-Up Display Colorido M View"
    ],
    fichaTecnica: {
      cilindrada: "2.993 cm³",
      torque: "66,3 kgfm a 2.750 rpm",
      velocidadeMaxima: "290 km/h (M Driver Package)",
      peso: "1.775 kg",
      tanque: "59 Litros",
      tracao: "Integral M xDrive selecionável para traseira pura"
    }
  }
];

export const vehiclesData = catalogVehicles.map((vehicle, index) => addDemoComparisonData(applyCatalogMedia(vehicle), index));
