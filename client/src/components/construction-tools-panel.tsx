import { useState } from "react";
import { Calculator, Ruler, DollarSign, Hammer, Brain, TrendingUp, Sparkles, Image as ImageIcon, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";

const clothingTypes = [
  { value: "tshirt", label: "Футболка" },
  { value: "hoodie", label: "Худи" },
  { value: "pants", label: "Брюки" },
  { value: "shorts", label: "Шорты" },
  { value: "jacket", label: "Куртка" },
  { value: "cargo", label: "Карго" }
];

const sizes = [
  { value: "XS", label: "XS" },
  { value: "S", label: "S" },
  { value: "M", label: "M" },
  { value: "L", label: "L" },
  { value: "XL", label: "XL" },
  { value: "XXL", label: "XXL" },
  { value: "XXXL", label: "XXXL" }
];

const fabricTypes = [
  { value: "jersey", label: "Кулирка пенье" },
  { value: "fleece", label: "Футер" },
  { value: "cotton", label: "Хлопок" },
  { value: "denim", label: "Деним" }
];

export default function ConstructionToolsPanel() {
  const [clothingType, setClothingType] = useState("tshirt");
  const [size, setSize] = useState("M");
  const [fabric, setFabric] = useState("jersey");
  const [quantity, setQuantity] = useState(1);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [currentTool, setCurrentTool] = useState<string>("");
  
  // AI Analysis states
  const [imageUrl, setImageUrl] = useState("");
  const [analysisResult, setAnalysisResult] = useState<any>(null);
  const [trends, setTrends] = useState<any[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [variations, setVariations] = useState<string[]>([]);

  // Embroidery states
  const [gridSize, setGridSize] = useState("40x40");
  const [colorCount, setColorCount] = useState("4");
  const [patternType, setPatternType] = useState("embroidery");
  const [patternPrompt, setPatternPrompt] = useState("");
  const [embroideryResult, setEmbroideryResult] = useState<any>(null);
  const [embroideryLoading, setEmbroideryLoading] = useState(false);

  const generateEmbroideryPattern = async () => {
    setEmbroideryLoading(true);
    setCurrentTool("embroidery");
    try {
      const response = await fetch('/api/construction/generate-embroidery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: patternPrompt,
          gridSize,
          colorCount: parseInt(colorCount),
          patternType
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        setEmbroideryResult(data);
      } else {
        alert('Ошибка при генерации швейной схемы');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при генерации швейной схемы');
    }
    setEmbroideryLoading(false);
  };

  const calculateFabric = async () => {
    setLoading(true);
    setCurrentTool("fabric");
    try {
      const response = await fetch('/api/construction/fabric-consumption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clothingType,
          size,
          fabricType: fabric,
          quantity: 1
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        setResult(data);
      } else {
        alert('Ошибка при расчете ткани');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при расчете ткани');
    }
    setLoading(false);
  };

  const generateSizes = async () => {
    setLoading(true);
    setCurrentTool("sizes");
    try {
      const response = await fetch(`/api/construction/size-chart/${clothingType}`);
      
      if (response.ok) {
        const data = await response.json();
        setResult(data);
      } else {
        alert('Ошибка при генерации размерной сетки');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при генерации размерной сетки');
    }
    setLoading(false);
  };

  const calculateCost = async () => {
    setLoading(true);
    setCurrentTool("cost");
    try {
      const response = await fetch('/api/construction/cost-calculation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clothingType,
          size,
          fabricKey: fabric,
          quantity,
          customOptions: {}
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        setResult(data);
      } else {
        alert('Ошибка при расчете себестоимости');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при расчете себестоимости');
    }
    setLoading(false);
  };

  // AI Analysis Functions
  const analyzeDesign = async () => {
    if (!imageUrl) {
      alert('Введите URL изображения');
      return;
    }
    
    setAiLoading(true);
    setCurrentTool("analysis");
    try {
      const response = await fetch('/api/design/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl,
          designType: clothingType
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        setAnalysisResult(data);
      } else {
        alert('Ошибка при анализе дизайна');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при анализе дизайна');
    }
    setAiLoading(false);
  };

  const generateVariations = async () => {
    if (!imageUrl) {
      alert('Введите URL изображения');
      return;
    }
    
    setAiLoading(true);
    setCurrentTool("variations");
    try {
      const response = await fetch('/api/design/generate-variations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalImageUrl: imageUrl,
          designType: clothingType,
          userId: 'current-user-id' // В реальном приложении получать из context
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        setVariations(data.variations);
      } else {
        alert('Ошибка при генерации вариаций');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при генерации вариаций');
    }
    setAiLoading(false);
  };

  const loadTrends = async () => {
    setAiLoading(true);
    setCurrentTool("trends");
    try {
      // Передаем тип одежды как параметр для фильтрации трендов
      const url = new URL('/api/design/trends', window.location.origin);
      if (clothingType && clothingType !== 'general') {
        url.searchParams.append('clothingType', clothingType);
      }
      const response = await fetch(url.toString());
      
      if (response.ok) {
        const data = await response.json();
        setTrends(data);
      } else {
        alert('Ошибка при загрузке трендов');
      }
    } catch (error) {
      console.error('Error:', error);
      alert('Ошибка при загрузке трендов');
    }
    setAiLoading(false);
  };

  return (
    <Card className="holographic border-purple-500/30" data-testid="construction-tools-panel">
      <CardHeader className="pb-3">
        <CardTitle className="text-purple-100 flex items-center space-x-2">
          <Brain className="h-5 w-5" />
          <span>BOOOM AI Инструменты</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Общие параметры */}
        <div className="space-y-3">
          <div className="space-y-2">
            <Label className="text-xs text-purple-300">Тип одежды</Label>
            <Select value={clothingType} onValueChange={setClothingType}>
              <SelectTrigger className="h-8 text-xs bg-black/50 border-purple-500/30" data-testid="select-clothing-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {clothingTypes.map(type => (
                  <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Система вкладок */}
        <Tabs defaultValue="construction" className="w-full">
          <TabsList className="grid w-full grid-cols-3 bg-black/50 border border-purple-500/30">
            <TabsTrigger 
              value="construction" 
              className="text-xs data-[state=active]:bg-purple-500/30 data-[state=active]:text-purple-100"
              data-testid="tab-construction"
            >
              <Hammer className="h-3 w-3 mr-1" />
              Конструкция
            </TabsTrigger>
            <TabsTrigger 
              value="ai-analysis" 
              className="text-xs data-[state=active]:bg-purple-500/30 data-[state=active]:text-purple-100"
              data-testid="tab-ai-analysis"
            >
              <Brain className="h-3 w-3 mr-1" />
              AI Анализ
            </TabsTrigger>
            <TabsTrigger 
              value="embroidery" 
              className="text-xs data-[state=active]:bg-purple-500/30 data-[state=active]:text-purple-100"
              data-testid="tab-embroidery"
            >
              <Zap className="h-3 w-3 mr-1" />
              🧵 Швейные схемы
            </TabsTrigger>
          </TabsList>

          {/* Вкладка конструкторских инструментов */}
          <TabsContent value="construction" className="space-y-3 mt-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-2">
                <Label className="text-xs text-purple-300">Размер</Label>
                <Select value={size} onValueChange={setSize}>
                  <SelectTrigger className="h-8 text-xs bg-black/50 border-purple-500/30" data-testid="select-size">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sizes.map(s => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-purple-300">Ткань</Label>
                <Select value={fabric} onValueChange={setFabric}>
                  <SelectTrigger className="h-8 text-xs bg-black/50 border-purple-500/30" data-testid="select-fabric">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fabricTypes.map(f => (
                      <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-purple-300">Количество</Label>
              <Input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                className="h-8 text-xs bg-black/50 border-purple-500/30"
                data-testid="input-quantity"
              />
            </div>

            <div className="space-y-2">
              <Button 
                onClick={calculateFabric}
                disabled={loading}
                className="w-full h-8 text-xs bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-100"
                data-testid="button-calculate-fabric"
              >
                <Ruler className="h-3 w-3 mr-1" />
                {loading && currentTool === "fabric" ? "Расчет..." : "Расход ткани"}
              </Button>
              
              <Button 
                onClick={generateSizes}
                disabled={loading}
                className="w-full h-8 text-xs bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-100"
                data-testid="button-generate-sizes"
              >
                <Calculator className="h-3 w-3 mr-1" />
                {loading && currentTool === "sizes" ? "Генерация..." : "Размерная сетка"}
              </Button>
              
              <Button 
                onClick={calculateCost}
                disabled={loading}
                className="w-full h-8 text-xs bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-100"
                data-testid="button-calculate-cost"
              >
                <DollarSign className="h-3 w-3 mr-1" />
                {loading && currentTool === "cost" ? "Расчет..." : "Себестоимость"}
              </Button>
            </div>
          </TabsContent>

          {/* Вкладка AI анализа */}
          <TabsContent value="ai-analysis" className="space-y-3 mt-3">
            <div className="space-y-2">
              <Label className="text-xs text-purple-300">URL изображения дизайна</Label>
              <Input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://example.com/design.jpg"
                className="h-8 text-xs bg-black/50 border-purple-500/30"
                data-testid="input-image-url"
              />
            </div>

            <div className="space-y-2">
              <Button 
                onClick={analyzeDesign}
                disabled={aiLoading || !imageUrl}
                className="w-full h-8 text-xs bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 text-cyan-100"
                data-testid="button-analyze-design"
              >
                <Brain className="h-3 w-3 mr-1" />
                {aiLoading && currentTool === "analysis" ? "Анализ..." : "AI Анализ дизайна"}
              </Button>
              
              <Button 
                onClick={generateVariations}
                disabled={aiLoading || !imageUrl}
                className="w-full h-8 text-xs bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-100"
                data-testid="button-generate-variations"
              >
                <Sparkles className="h-3 w-3 mr-1" />
                {aiLoading && currentTool === "variations" ? "Генерация..." : "Создать вариации"}
              </Button>
              
              <Button 
                onClick={loadTrends}
                disabled={aiLoading}
                className="w-full h-8 text-xs bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/30 text-orange-100"
                data-testid="button-load-trends"
              >
                <TrendingUp className="h-3 w-3 mr-1" />
                {aiLoading && currentTool === "trends" ? "Загрузка..." : "Актуальные тренды"}
              </Button>
            </div>
          </TabsContent>

          {/* Вкладка швейных схем */}
          <TabsContent value="embroidery" className="space-y-3 mt-3">
            <div className="space-y-3">
              <div className="space-y-2">
                <Label className="text-xs text-purple-300">Описание паттерна</Label>
                <Input
                  type="text"
                  value={patternPrompt}
                  onChange={(e) => setPatternPrompt(e.target.value)}
                  placeholder="геометрический узор, цветы, логотип компании..."
                  className="h-8 text-xs bg-black/50 border-purple-500/30"
                  data-testid="input-pattern-prompt"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-2">
                  <Label className="text-xs text-purple-300">Размер сетки</Label>
                  <Select value={gridSize} onValueChange={setGridSize}>
                    <SelectTrigger className="h-8 text-xs bg-black/50 border-purple-500/30" data-testid="select-grid-size">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="20x20">20x20</SelectItem>
                      <SelectItem value="40x40">40x40</SelectItem>
                      <SelectItem value="60x60">60x60</SelectItem>
                      <SelectItem value="80x80">80x80</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs text-purple-300">Цвета</Label>
                  <Select value={colorCount} onValueChange={setColorCount}>
                    <SelectTrigger className="h-8 text-xs bg-black/50 border-purple-500/30" data-testid="select-color-count">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2">2</SelectItem>
                      <SelectItem value="3">3</SelectItem>
                      <SelectItem value="4">4</SelectItem>
                      <SelectItem value="8">8</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs text-purple-300">Тип</Label>
                  <Select value={patternType} onValueChange={setPatternType}>
                    <SelectTrigger className="h-8 text-xs bg-black/50 border-purple-500/30" data-testid="select-pattern-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="embroidery">Вышивка</SelectItem>
                      <SelectItem value="jacquard">Жаккард</SelectItem>
                      <SelectItem value="intarsia">Интарсия</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button 
                onClick={generateEmbroideryPattern}
                disabled={embroideryLoading || !patternPrompt.trim()}
                className="w-full h-8 text-xs bg-yellow-500/20 hover:bg-yellow-500/30 border border-yellow-500/30 text-yellow-100"
                data-testid="button-generate-embroidery"
              >
                <Zap className="h-3 w-3 mr-1" />
                {embroideryLoading ? "Создание схемы..." : "🧵 Создать швейную схему"}
              </Button>
            </div>
          </TabsContent>
        </Tabs>

        {/* Результаты */}
        {result && !currentTool.startsWith("ai") && (
          <Card className="border-purple-500/20 bg-purple-500/5" data-testid="calculation-result">
            <CardContent className="p-3">
              {currentTool === "fabric" && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-purple-300">Расход ткани</div>
                  <div className="text-sm text-white">
                    Общий расход: <span className="font-bold">{result.totalConsumption}м</span>
                  </div>
                  {result.breakdown && (
                    <div className="text-xs text-purple-400 mt-2">
                      {result.breakdown.map((part: any, index: number) => (
                        <div key={index}>• {part.part}: {part.area}м²</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {currentTool === "sizes" && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-purple-300">Размерная сетка</div>
                  <div className="space-y-1">
                    {Object.entries(result).map(([size, measurements]) => (
                      <div key={size} className="text-xs">
                        <span className="text-purple-300 font-medium">{size}:</span>
                        <span className="text-white ml-2">
                          {Object.entries(measurements as Record<string, number>)
                            .map(([key, value]) => `${key} ${value}см`)
                            .join(', ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentTool === "cost" && (
                <div className="space-y-1">
                  <div className="text-xs font-medium text-purple-300">Себестоимость</div>
                  <div className="text-sm text-white">
                    Итого: <span className="font-bold text-green-400">{result.totalPerItem}₽/шт</span>
                  </div>
                  {result.breakdown && result.breakdown.fabric && (
                    <div className="text-xs text-purple-400 space-y-1 mt-2">
                      <div>• Ткань: {result.breakdown.fabric.total}₽</div>
                      <div>• Фурнитура: {result.accessoryCost || 0}₽</div>
                      <div>• Работа: {result.serviceCost || 0}₽</div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* AI Результаты */}
        {analysisResult && currentTool === "analysis" && (
          <Card className="border-cyan-500/20 bg-cyan-500/5" data-testid="ai-analysis-result">
            <CardContent className="p-3 space-y-2">
              <div className="text-xs font-medium text-cyan-300 flex items-center">
                <Brain className="h-3 w-3 mr-1" />
                AI Анализ дизайна
              </div>
              
              <div className="space-y-2">
                <div>
                  <div className="text-xs text-cyan-400">Соответствие трендам:</div>
                  <div className="flex items-center space-x-2">
                    <Progress value={analysisResult.trendsScore} className="flex-1 h-2" />
                    <span className="text-xs font-bold text-white">{analysisResult.trendsScore}/100</span>
                  </div>
                </div>
                
                <div className="text-xs text-white">
                  {analysisResult.analysis}
                </div>
                
                {analysisResult.recommendations && analysisResult.recommendations.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs text-cyan-400">Рекомендации:</div>
                    {analysisResult.recommendations.map((rec: any, index: number) => (
                      <div key={index} className="text-xs">
                        <Badge 
                          variant="outline" 
                          className={`text-xs mr-1 ${
                            rec.impact === 'high' ? 'border-red-500 text-red-400' :
                            rec.impact === 'medium' ? 'border-yellow-500 text-yellow-400' :
                            'border-green-500 text-green-400'
                          }`}
                        >
                          {rec.type}
                        </Badge>
                        <span className="text-white">{rec.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Тренды */}
        {trends.length > 0 && currentTool === "trends" && (
          <Card className="border-orange-500/20 bg-orange-500/5" data-testid="trends-result">
            <CardContent className="p-3 space-y-2">
              <div className="text-xs font-medium text-orange-300 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                Актуальные тренды
              </div>
              
              <div className="space-y-2">
                {trends.slice(0, 5).map((trend: any, index: number) => (
                  <div key={index} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-white">{trend.trendName}</span>
                      <div className="flex items-center space-x-1">
                        <span className="text-xs text-orange-400">{trend.popularity}%</span>
                        <span className={`text-xs ${trend.popularityChange > 0 ? 'text-green-400' : 'text-red-400'}`}>
                          {trend.popularityChange > 0 ? '+' : ''}{trend.popularityChange}%
                        </span>
                      </div>
                    </div>
                    
                    <Progress value={trend.popularity} className="h-1" />
                    
                    <div className="text-xs text-gray-400">{trend.description}</div>
                    
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline" className="text-xs border-orange-500/30 text-orange-300">
                        {trend.category}
                      </Badge>
                      <Badge variant="outline" className="text-xs border-orange-500/30 text-orange-300">
                        {trend.targetDemographic}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Вариации */}
        {variations.length > 0 && currentTool === "variations" && (
          <Card className="border-emerald-500/20 bg-emerald-500/5" data-testid="variations-result">
            <CardContent className="p-3 space-y-2">
              <div className="text-xs font-medium text-emerald-300 flex items-center">
                <Sparkles className="h-3 w-3 mr-1" />
                Сгенерированные вариации
              </div>
              
              <div className="grid grid-cols-1 gap-2">
                {variations.map((variation: string, index: number) => (
                  <div key={index} className="space-y-1">
                    <div className="text-xs text-emerald-400">Вариация {index + 1}:</div>
                    <div className="flex items-center space-x-2">
                      <ImageIcon className="h-3 w-3 text-emerald-300" />
                      <a 
                        href={variation} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-xs text-white hover:text-emerald-300 underline"
                      >
                        Посмотреть вариацию
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Швейные схемы результаты */}
        {embroideryResult && currentTool === "embroidery" && (
          <Card className="border-yellow-500/20 bg-yellow-500/5" data-testid="embroidery-result">
            <CardContent className="p-3 space-y-2">
              <div className="text-xs font-medium text-yellow-300 flex items-center">
                <Zap className="h-3 w-3 mr-1" />
                🧵 Швейная схема готова
              </div>
              
              <div className="space-y-2">
                {embroideryResult.previewUrl && (
                  <div className="space-y-1">
                    <div className="text-xs text-yellow-400">Превью схемы:</div>
                    <img 
                      src={embroideryResult.previewUrl} 
                      alt="Preview embroidery pattern"
                      className="w-full border border-yellow-500/30 rounded"
                      data-testid="embroidery-preview"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-xs text-yellow-400">Параметры:</div>
                  <div className="text-xs text-white space-y-1">
                    <div>• Сетка: {embroideryResult.gridSize}</div>
                    <div>• Цвета: {embroideryResult.colorCount}</div>
                    <div>• Тип: {embroideryResult.patternType}</div>
                    <div>• Стежков: {embroideryResult.stitchCount || 'Н/Д'}</div>
                  </div>
                </div>

                {embroideryResult.downloadUrls && (
                  <div className="space-y-2">
                    <div className="text-xs text-yellow-400">Скачать файлы для швейной машины:</div>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.entries(embroideryResult.downloadUrls).map(([format, url]) => (
                        <a
                          key={format}
                          href={url as string}
                          download
                          className="text-xs bg-yellow-500/20 hover:bg-yellow-500/30 border border-yellow-500/30 text-yellow-100 px-2 py-1 rounded text-center"
                          data-testid={`download-${format}`}
                        >
                          .{format.toUpperCase()}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </CardContent>
    </Card>
  );
}