import {
  ArrowRight, AtSign, Award, BarChart3, Bell, BookOpen, Briefcase, Calendar, Camera, Check, CheckCircle2, Clock,
  Cloud, Code2, Coffee, Compass, CreditCard, Gift, Globe, Heart, Home, Image, Layers, Leaf, Lightbulb, Lock, Mail,
  MapPin, MessageCircle, Mic, Monitor, Music, Package, Palette, Phone, PieChart, Rocket, Search, Send, Settings,
  Shield, ShoppingBag, Smartphone, Sparkles, Star, Sun, Target, ThumbsUp, Timer, TrendingUp, Truck, Users, Video,
  Wallet, Wrench, Zap,
} from 'lucide-react'
import type { ComponentType } from 'react'

export const ICONS: Record<string, ComponentType<{ size?: number; strokeWidth?: number; color?: string; 'aria-hidden'?: boolean }>> = {
  'arrow-right': ArrowRight, 'at-sign': AtSign, award: Award, chart: BarChart3, bell: Bell, book: BookOpen,
  briefcase: Briefcase, calendar: Calendar, camera: Camera, check: Check, 'check-circle': CheckCircle2, clock: Clock,
  cloud: Cloud, code: Code2, coffee: Coffee, compass: Compass, card: CreditCard, gift: Gift, globe: Globe, heart: Heart,
  home: Home, image: Image, layers: Layers, leaf: Leaf, lightbulb: Lightbulb, lock: Lock, mail: Mail, 'map-pin': MapPin,
  message: MessageCircle, mic: Mic, monitor: Monitor, music: Music, package: Package, palette: Palette, phone: Phone,
  'pie-chart': PieChart, rocket: Rocket, search: Search, send: Send, settings: Settings, shield: Shield,
  'shopping-bag': ShoppingBag, smartphone: Smartphone, sparkles: Sparkles, star: Star, sun: Sun, target: Target,
  'thumbs-up': ThumbsUp, timer: Timer, trending: TrendingUp, truck: Truck, users: Users, video: Video, wallet: Wallet,
  wrench: Wrench, zap: Zap,
}

export const ICON_NAMES = Object.keys(ICONS)
