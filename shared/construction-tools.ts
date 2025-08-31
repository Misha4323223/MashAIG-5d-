// Конструкторские инструменты для арт-цеха BOOOMERANGS
import { z } from "zod";

// Типы одежды для расчетов
export type ClothingType = 
  | 'tshirt' | 'hoodie' | 'pants' | 'shorts' | 'jacket' 
  | 'dress' | 'skirt' | 'tank' | 'sweatshirt' | 'cargo';

// Размерная сетка
export type Size = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';

// Тип ткани для расчета расхода
export interface FabricType {
  name: string;
  width: number; // ширина ткани в см
  shrinkage: number; // усадка в %
  waste: number; // отходы в %
}

// Предустановленные типы тканей
export const FABRIC_TYPES: Record<string, FabricType> = {
  cotton: { name: 'Хлопок', width: 150, shrinkage: 5, waste: 10 },
  jersey: { name: 'Кулирка пенье', width: 180, shrinkage: 3, waste: 8 },
  fleece: { name: 'Флис', width: 150, shrinkage: 2, waste: 12 },
  denim: { name: 'Деним', width: 140, shrinkage: 4, waste: 15 },
  polyester: { name: 'Полиэстер', width: 150, shrinkage: 1, waste: 7 },
  wool: { name: 'Шерсть', width: 140, shrinkage: 8, waste: 18 },
  linen: { name: 'Лен', width: 150, shrinkage: 10, waste: 20 }
};

// Базовые размеры для каждого типа одежды (размер M)
export const BASE_MEASUREMENTS: Record<ClothingType, {
  length: number;
  width: number;
  additionalParts: { name: string; length: number; width: number; count: number }[];
}> = {
  tshirt: {
    length: 68,
    width: 52,
    additionalParts: [
      { name: 'рукав', length: 22, width: 20, count: 2 }
    ]
  },
  hoodie: {
    length: 70,
    width: 58,
    additionalParts: [
      { name: 'рукав', length: 65, width: 24, count: 2 },
      { name: 'капюшон', length: 32, width: 40, count: 1 },
      { name: 'карман', length: 20, width: 15, count: 1 }
    ]
  },
  pants: {
    length: 110,
    width: 48,
    additionalParts: [
      { name: 'штанина', length: 78, width: 24, count: 2 },
      { name: 'пояс', length: 80, width: 4, count: 1 }
    ]
  },
  shorts: {
    length: 35,
    width: 48,
    additionalParts: [
      { name: 'штанина', length: 35, width: 26, count: 2 },
      { name: 'пояс', length: 80, width: 4, count: 1 }
    ]
  },
  jacket: {
    length: 65,
    width: 56,
    additionalParts: [
      { name: 'рукав', length: 62, width: 26, count: 2 },
      { name: 'воротник', length: 50, width: 8, count: 1 },
      { name: 'карман', length: 16, width: 12, count: 2 }
    ]
  },
  dress: {
    length: 95,
    width: 48,
    additionalParts: [
      { name: 'рукав', length: 20, width: 18, count: 2 }
    ]
  },
  skirt: {
    length: 45,
    width: 48,
    additionalParts: [
      { name: 'пояс', length: 80, width: 4, count: 1 }
    ]
  },
  tank: {
    length: 60,
    width: 48,
    additionalParts: []
  },
  sweatshirt: {
    length: 66,
    width: 56,
    additionalParts: [
      { name: 'рукав', length: 60, width: 22, count: 2 }
    ]
  },
  cargo: {
    length: 110,
    width: 52,
    additionalParts: [
      { name: 'штанина', length: 78, width: 28, count: 2 },
      { name: 'карман-карго', length: 18, width: 14, count: 4 },
      { name: 'пояс', length: 85, width: 4, count: 1 }
    ]
  }
};

// Коэффициенты для размерной градации
export const SIZE_COEFFICIENTS: Record<Size, number> = {
  XS: 0.85,
  S: 0.92,
  M: 1.0,
  L: 1.08,
  XL: 1.16,
  XXL: 1.24,
  XXXL: 1.32
};

// Расчет расхода ткани
export function calculateFabricConsumption(
  clothingType: ClothingType,
  size: Size,
  fabricType: FabricType,
  quantity: number = 1
): {
  totalConsumption: number; // в метрах
  breakdown: Array<{
    part: string;
    length: number;
    width: number;
    area: number; // в кв.м
  }>;
  fabricDetails: {
    withShrinkage: number;
    withWaste: number;
    finalAmount: number;
  };
} {
  const baseMeasurements = BASE_MEASUREMENTS[clothingType];
  const sizeCoeff = SIZE_COEFFICIENTS[size];
  
  // Расчет основной детали
  const mainLength = baseMeasurements.length * sizeCoeff;
  const mainWidth = baseMeasurements.width * sizeCoeff;
  const mainArea = (mainLength * mainWidth) / 10000; // перевод в кв.м
  
  const breakdown = [
    {
      part: 'основная деталь',
      length: Math.round(mainLength),
      width: Math.round(mainWidth),
      area: mainArea
    }
  ];
  
  // Расчет дополнительных деталей
  let totalArea = mainArea;
  
  baseMeasurements.additionalParts.forEach(part => {
    const partLength = part.length * sizeCoeff;
    const partWidth = part.width * sizeCoeff;
    const partArea = (partLength * partWidth * part.count) / 10000;
    
    breakdown.push({
      part: `${part.name} x${part.count}`,
      length: Math.round(partLength),
      width: Math.round(partWidth),
      area: partArea
    });
    
    totalArea += partArea;
  });
  
  // Расчет расхода с учетом ширины ткани
  const fabricWidthM = fabricType.width / 100;
  let rawConsumption = totalArea / fabricWidthM;
  
  // Учитываем усадку
  const withShrinkage = rawConsumption * (1 + fabricType.shrinkage / 100);
  
  // Учитываем отходы
  const withWaste = withShrinkage * (1 + fabricType.waste / 100);
  
  // Финальное количество с округлением вверх до 0.1м
  const finalAmount = Math.ceil(withWaste * 10) / 10 * quantity;
  
  return {
    totalConsumption: finalAmount,
    breakdown,
    fabricDetails: {
      withShrinkage: Math.round(withShrinkage * 100) / 100,
      withWaste: Math.round(withWaste * 100) / 100,
      finalAmount
    }
  };
}

// Генератор размерной сетки
export function generateSizeChart(clothingType: ClothingType): Record<Size, Record<string, number>> {
  const baseMeasurements = BASE_MEASUREMENTS[clothingType];
  const sizeChart: Record<Size, Record<string, number>> = {} as any;
  
  Object.entries(SIZE_COEFFICIENTS).forEach(([size, coeff]) => {
    sizeChart[size as Size] = {
      'длина': Math.round(baseMeasurements.length * coeff),
      'ширина': Math.round(baseMeasurements.width * coeff),
    };
    
    // Добавляем размеры дополнительных деталей
    baseMeasurements.additionalParts.forEach(part => {
      if (part.name === 'рукав') {
        sizeChart[size as Size]['длина рукава'] = Math.round(part.length * coeff);
      } else if (part.name === 'штанина') {
        sizeChart[size as Size]['длина штанины'] = Math.round(part.length * coeff);
      } else if (part.name === 'капюшон') {
        sizeChart[size as Size]['глубина капюшона'] = Math.round(part.length * coeff);
      }
    });
  });
  
  return sizeChart;
}

// База цен на материалы (в рублях за метр/штуку)
export const MATERIAL_PRICES = {
  fabrics: {
    cotton: 450,
    jersey: 380,
    fleece: 520,
    denim: 680,
    polyester: 320,
    wool: 890,
    linen: 650
  },
  accessories: {
    zipper_20cm: 85,
    zipper_50cm: 120,
    button_metal: 25,
    button_plastic: 15,
    elastic_1m: 35,
    thread_1000m: 180,
    label_woven: 12,
    drawstring_1m: 45,
    rivet: 18,
    eyelet: 8
  },
  services: {
    cutting_per_item: 50,
    sewing_tshirt: 180,
    sewing_hoodie: 380,
    sewing_pants: 320,
    sewing_shorts: 220,
    sewing_jacket: 480,
    sewing_dress: 350,
    sewing_skirt: 200,
    quality_control: 25,
    packaging: 15
  }
};

// Функция расчета себестоимости
export function calculateProductCost(
  clothingType: ClothingType,
  size: Size,
  fabricKey: keyof typeof MATERIAL_PRICES.fabrics,
  quantity: number = 1,
  customOptions: {
    hasZipper?: boolean;
    zipperLength?: number;
    buttonCount?: number;
    hasDrawstring?: boolean;
    labelCount?: number;
  } = {}
): {
  materialCost: number;
  accessoryCost: number;
  serviceCost: number;
  totalPerItem: number;
  totalForQuantity: number;
  breakdown: {
    fabric: { meters: number; pricePerMeter: number; total: number };
    accessories: Array<{ item: string; quantity: number; price: number; total: number }>;
    services: Array<{ service: string; price: number; total: number }>;
  };
} {
  // Расчет ткани
  const fabricType = FABRIC_TYPES[fabricKey];
  const fabricConsumption = calculateFabricConsumption(clothingType, size, fabricType);
  const fabricPrice = MATERIAL_PRICES.fabrics[fabricKey];
  const fabricCost = fabricConsumption.totalConsumption * fabricPrice;
  
  // Расчет фурнитуры
  const accessories: Array<{ item: string; quantity: number; price: number; total: number }> = [];
  let accessoryCost = 0;
  
  // Нитки (базовая потребность)
  const threadUsage = clothingType === 'hoodie' || clothingType === 'jacket' ? 0.8 : 0.5;
  accessories.push({
    item: 'нитки',
    quantity: threadUsage,
    price: MATERIAL_PRICES.accessories.thread_1000m,
    total: threadUsage * MATERIAL_PRICES.accessories.thread_1000m
  });
  accessoryCost += threadUsage * MATERIAL_PRICES.accessories.thread_1000m;
  
  // Бирки
  const labelCount = customOptions.labelCount || 1;
  accessories.push({
    item: 'бирки',
    quantity: labelCount,
    price: MATERIAL_PRICES.accessories.label_woven,
    total: labelCount * MATERIAL_PRICES.accessories.label_woven
  });
  accessoryCost += labelCount * MATERIAL_PRICES.accessories.label_woven;
  
  // Молния
  if (customOptions.hasZipper) {
    const zipperLength = customOptions.zipperLength || 50;
    const zipperPrice = zipperLength <= 20 ? 
      MATERIAL_PRICES.accessories.zipper_20cm : 
      MATERIAL_PRICES.accessories.zipper_50cm;
    
    accessories.push({
      item: `молния ${zipperLength}см`,
      quantity: 1,
      price: zipperPrice,
      total: zipperPrice
    });
    accessoryCost += zipperPrice;
  }
  
  // Пуговицы
  if (customOptions.buttonCount && customOptions.buttonCount > 0) {
    const buttonPrice = MATERIAL_PRICES.accessories.button_metal;
    accessories.push({
      item: 'пуговицы',
      quantity: customOptions.buttonCount,
      price: buttonPrice,
      total: customOptions.buttonCount * buttonPrice
    });
    accessoryCost += customOptions.buttonCount * buttonPrice;
  }
  
  // Шнурок
  if (customOptions.hasDrawstring) {
    accessories.push({
      item: 'шнурок 1м',
      quantity: 1,
      price: MATERIAL_PRICES.accessories.drawstring_1m,
      total: MATERIAL_PRICES.accessories.drawstring_1m
    });
    accessoryCost += MATERIAL_PRICES.accessories.drawstring_1m;
  }
  
  // Резинка (для худи, штанов, шорт)
  if (['hoodie', 'pants', 'shorts', 'sweatshirt'].includes(clothingType)) {
    const elasticLength = clothingType === 'hoodie' || clothingType === 'sweatshirt' ? 0.8 : 1.2;
    accessories.push({
      item: `резинка ${elasticLength}м`,
      quantity: elasticLength,
      price: MATERIAL_PRICES.accessories.elastic_1m,
      total: elasticLength * MATERIAL_PRICES.accessories.elastic_1m
    });
    accessoryCost += elasticLength * MATERIAL_PRICES.accessories.elastic_1m;
  }
  
  // Расчет услуг
  const services: Array<{ service: string; price: number; total: number }> = [];
  let serviceCost = 0;
  
  // Раскрой
  services.push({
    service: 'раскрой',
    price: MATERIAL_PRICES.services.cutting_per_item,
    total: MATERIAL_PRICES.services.cutting_per_item
  });
  serviceCost += MATERIAL_PRICES.services.cutting_per_item;
  
  // Пошив
  const sewingKey = `sewing_${clothingType}` as keyof typeof MATERIAL_PRICES.services;
  const sewingPrice = MATERIAL_PRICES.services[sewingKey] || MATERIAL_PRICES.services.sewing_tshirt;
  services.push({
    service: 'пошив',
    price: sewingPrice,
    total: sewingPrice
  });
  serviceCost += sewingPrice;
  
  // Контроль качества
  services.push({
    service: 'ОТК',
    price: MATERIAL_PRICES.services.quality_control,
    total: MATERIAL_PRICES.services.quality_control
  });
  serviceCost += MATERIAL_PRICES.services.quality_control;
  
  // Упаковка
  services.push({
    service: 'упаковка',
    price: MATERIAL_PRICES.services.packaging,
    total: MATERIAL_PRICES.services.packaging
  });
  serviceCost += MATERIAL_PRICES.services.packaging;
  
  const totalPerItem = fabricCost + accessoryCost + serviceCost;
  const totalForQuantity = totalPerItem * quantity;
  
  return {
    materialCost: Math.round(fabricCost),
    accessoryCost: Math.round(accessoryCost),
    serviceCost: Math.round(serviceCost),
    totalPerItem: Math.round(totalPerItem),
    totalForQuantity: Math.round(totalForQuantity),
    breakdown: {
      fabric: {
        meters: fabricConsumption.totalConsumption,
        pricePerMeter: fabricPrice,
        total: Math.round(fabricCost)
      },
      accessories,
      services
    }
  };
}

// Валидационные схемы
export const fabricConsumptionSchema = z.object({
  clothingType: z.enum(['tshirt', 'hoodie', 'pants', 'shorts', 'jacket', 'dress', 'skirt', 'tank', 'sweatshirt', 'cargo']),
  size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']),
  fabricType: z.string(),
  quantity: z.number().min(1).default(1)
});

export const costCalculationSchema = z.object({
  clothingType: z.enum(['tshirt', 'hoodie', 'pants', 'shorts', 'jacket', 'dress', 'skirt', 'tank', 'sweatshirt', 'cargo']),
  size: z.enum(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']),
  fabricKey: z.enum(['cotton', 'jersey', 'fleece', 'denim', 'polyester', 'wool', 'linen']),
  quantity: z.number().min(1).default(1),
  customOptions: z.object({
    hasZipper: z.boolean().optional(),
    zipperLength: z.number().optional(),
    buttonCount: z.number().optional(),
    hasDrawstring: z.boolean().optional(),
    labelCount: z.number().optional()
  }).optional()
});

export type FabricConsumptionInput = z.infer<typeof fabricConsumptionSchema>;
export type CostCalculationInput = z.infer<typeof costCalculationSchema>;